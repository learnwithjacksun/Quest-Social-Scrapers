import { createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import type { WebhooksConfig } from "../config.js";
import { ApiError } from "../errors.js";

/**
 * Addresses a webhook must not reach unless WEBHOOK_ALLOW_PRIVATE=true: the
 * gateway sits next to Redis and the scrapers, and a webhook URL is chosen by
 * whoever holds an API key.
 */
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
] as const) {
  PRIVATE.addSubnet(net, bits, "ipv4");
}
for (const [net, bits] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
] as const) {
  PRIVATE.addSubnet(net, bits, "ipv6");
}

function isPrivate(address: string): boolean {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (mapped) return PRIVATE.check(mapped, "ipv4");
  return PRIVATE.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
}

/** Shape check when a job is created. */
export function validateWebhookUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError("bad_request", "webhook must be a full http(s) URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ApiError("bad_request", "webhook must be an http(s) URL");
  }
  if (url.username || url.password) throw new ApiError("bad_request", "webhook URL must not contain credentials");
  return url;
}

/** Resolves the host and refuses private addresses (checked again at each delivery). */
export async function assertPublicHost(url: URL, cfg: WebhooksConfig): Promise<void> {
  if (cfg.allowPrivate) return;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new ApiError("bad_request", "webhook host is a private address (set WEBHOOK_ALLOW_PRIVATE=true to allow)");
  }
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.length === 0 || addresses.some(isPrivate)) {
    throw new ApiError("bad_request", "webhook host is a private address (set WEBHOOK_ALLOW_PRIVATE=true to allow)");
  }
}

/**
 * Signature: X-Signature: sha256=<hex HMAC-SHA256 of "<X-Timestamp>.<raw body>">
 * with WEBHOOK_SECRET. Receivers should recompute it and reject old timestamps.
 */
export function sign(secret: string, timestamp: string, body: string): string {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

export interface DeliveryResult {
  ok: boolean;
  attempts: number;
  error: string | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POSTs the payload, retrying with growing pauses (base, 3x base, 9x base, ...). */
export async function deliver(
  urlString: string,
  payload: { event: string; job: unknown },
  jobId: string,
  cfg: WebhooksConfig,
): Promise<DeliveryResult> {
  const body = JSON.stringify(payload);
  let lastError: string | null = null;
  const maxAttempts = 1 + cfg.retries;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1) await sleep(cfg.retryBaseMs * 3 ** (attempt - 2));
    try {
      const url = validateWebhookUrl(urlString);
      await assertPublicHost(url, cfg);
      const timestamp = String(Math.floor(Date.now() / 1000));
      const headers: Record<string, string> = {
        "content-type": "application/json",
        "user-agent": "social-scraper-api-webhook/1",
        "x-job-id": jobId,
        "x-event": payload.event,
        "x-timestamp": timestamp,
      };
      if (cfg.secret) headers["x-signature"] = sign(cfg.secret, timestamp, body);
      const res = await fetch(url, {
        method: "POST",
        headers,
        body,
        redirect: "manual", // a redirect could point at a private address
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
      await res.body?.cancel();
      if (res.status >= 200 && res.status < 300) return { ok: true, attempts: attempt, error: null };
      lastError = `HTTP ${res.status}`;
      // 4xx other than 408/429 won't fix themselves
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        return { ok: false, attempts: attempt, error: lastError };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (err instanceof ApiError) return { ok: false, attempts: attempt, error: lastError }; // private host
    }
  }
  return { ok: false, attempts: maxAttempts, error: lastError };
}
