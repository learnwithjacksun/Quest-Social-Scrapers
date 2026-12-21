import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { parseCookies } from "./downloads/cookies.js";

/**
 * Load gateway/.env when present. Variables already set in the real
 * environment (shell, Docker, CI) win over the file, as with dotenv.
 */
export function loadDotEnv(path = ".env", env: NodeJS.ProcessEnv = process.env) {
  if (!existsSync(path)) return;
  for (const [k, v] of Object.entries(parseEnv(readFileSync(path, "utf8")))) {
    if (env[k] === undefined) env[k] = v;
  }
}
if (process.env.NODE_ENV !== "test") loadDotEnv();

export interface ApiKey {
  /** Label shown in logs and used as the rate-limit bucket; never the key itself. */
  name: string;
  key: string;
}

export interface Config {
  host: string;
  port: number;
  publicUrl: string | undefined;
  logLevel: string;
  trustProxy: boolean;
  authDisabled: boolean;
  apiKeys: ApiKey[];
  redisUrl: string | undefined;
  rateLimit: { max: number; window: string };
  cache: { enabled: boolean; maxMemoryEntries: number };
  upstreamTimeoutMs: number;
  upstreams: Record<string, string>;
  /** true = any origin; a list = only those. */
  corsOrigin: string[] | boolean;
  jobs: JobsConfig;
  webhooks: WebhooksConfig;
  accounts: AccountsConfig;
  downloads: DownloadsConfig;
}

export interface DownloadsConfig {
  /** How long the signed links from /v1/media work. */
  linkTtlMin: number;
  maxBytes: number;
  /** Downloads one caller may run at the same time. */
  maxConcurrent: number;
  /** yt-dlp downloads running at once, over all callers. */
  maxYtdlp: number;
  timeoutMs: number;
  /** Command names or full paths; detected at startup. */
  ffmpegPath: string;
  ytdlpPath: string;
  /** Proxy for yt-dlp's YouTube downloads (YOUTUBE_PROXY, the same variable the YouTube scraper reads). */
  youtubeProxy: string | undefined;
  /**
   * The text of a cookies.txt from a signed-in YouTube session (YOUTUBE_COOKIES, as text or base64).
   * YouTube refuses data-center addresses with "Sign in to confirm you're not a bot"; a signed-in
   * session gets past it. When set, qualities are listed by yt-dlp instead of the YouTube scraper.
   */
  youtubeCookies: string | undefined;
  /** Signs download links. Derived from KEY_ENCRYPTION_SECRET when unset; random per start as a last resort. */
  tokenSecret: string | undefined;
  /** Extra hosts downloads may fetch from (tests). */
  extraAllowedHosts: string[];
}

/** Self-serve keys by email. Off when mongoUri is unset. */
export interface AccountsConfig {
  mongoUri: string | undefined;
  mongoDb: string;
  /** Encrypts stored keys so they can be shown again after an email code. */
  encryptionSecret: string | undefined;
  codeTtlMin: number;
  brevo: { apiKey: string | undefined; senderEmail: string | undefined; senderName: string; apiUrl: string };
  /** No Brevo key outside production: write codes to the server log instead of emailing them. */
  logCodes: boolean;
}

export interface JobsConfig {
  /** Jobs running at the same time (per gateway process). */
  concurrency: number;
  /** Pause between two pages of one job: keeps big pulls gentle on the platforms. */
  pageDelayMs: number;
  /** Highest `limit` a paged job may ask for. */
  maxItems: number;
  /** Most usernames / ids / links in one bulk job. */
  maxInputs: number;
  /** Queued + running jobs allowed per API key. */
  maxActivePerKey: number;
  /** How long finished jobs and their results are kept. */
  retentionHours: number;
  /** Retries of one failed page / input before the job gives up on it. */
  retries: number;
  retryBaseMs: number;
  pollMs: number;
}

export interface WebhooksConfig {
  /** Signs every webhook (X-Signature) when set. */
  secret: string | undefined;
  /** Allow webhooks to private / local addresses (off: they could reach internal services). */
  allowPrivate: boolean;
  retries: number;
  retryBaseMs: number;
  timeoutMs: number;
}

function int(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** A tool installed in the project's Python venv (api/.venv), if there is one. */
function venvTool(name: string): string | undefined {
  const exe = process.platform === "win32" ? ["Scripts", `${name}.exe`] : ["bin", name];
  const path = resolve("..", ".venv", ...exe);
  return existsSync(path) ? path : undefined;
}

/** Like int(), but 0 is a valid value. */
function int0(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function bool(value: string | undefined, fallback = false): boolean {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

/**
 * API_KEYS="alice:sk_abc,bob:sk_def" or just "sk_abc,sk_def".
 * Unnamed keys get the label key-1, key-2, ...
 */
export function parseApiKeys(raw: string | undefined): ApiKey[] {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entry, i) => {
      const at = entry.indexOf(":");
      return at > 0
        ? { name: entry.slice(0, at).trim(), key: entry.slice(at + 1).trim() }
        : { name: `key-${i + 1}`, key: entry };
    });
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const apiKeys = parseApiKeys(env.API_KEYS);
  const authDisabled = bool(env.AUTH_DISABLED);
  const mongoUri = env.MONGODB_URI?.trim() || undefined;
  if (!authDisabled && apiKeys.length === 0 && !mongoUri) {
    throw new Error(
      "No way to authenticate. Set MONGODB_URI (self-serve keys by email), API_KEYS " +
        "(run `npm run keygen` to make one), or AUTH_DISABLED=true for a private local setup.",
    );
  }
  const encryptionSecret = env.KEY_ENCRYPTION_SECRET?.trim() || undefined;
  if (encryptionSecret && encryptionSecret.length < 32) {
    throw new Error("KEY_ENCRYPTION_SECRET must be at least 32 characters (or unset).");
  }
  const brevoKey = env.BREVO_API_KEY?.trim() || undefined;

  const cors = env.CORS_ORIGIN?.trim();
  return {
    host: env.HOST || "0.0.0.0",
    port: int(env.PORT, 3000),
    publicUrl: env.PUBLIC_URL || undefined,
    logLevel: env.LOG_LEVEL || "info",
    trustProxy: bool(env.TRUST_PROXY),
    authDisabled,
    apiKeys,
    redisUrl: env.REDIS_URL || undefined,
    rateLimit: { max: int(env.RATE_LIMIT_MAX, 120), window: env.RATE_LIMIT_WINDOW || "1 minute" },
    cache: { enabled: !bool(env.CACHE_DISABLED), maxMemoryEntries: int(env.CACHE_MAX_ENTRIES, 5000) },
    upstreamTimeoutMs: int(env.UPSTREAM_TIMEOUT_MS, 90_000),
    upstreams: {
      tiktok: env.TIKTOK_URL || "http://localhost:8001",
      youtube: env.YOUTUBE_URL || "http://localhost:8002",
      twitter: env.TWITTER_URL || "http://localhost:8003",
      instagram: env.INSTAGRAM_URL || "http://localhost:8004",
      threads: env.THREADS_URL || "http://localhost:8005",
      yandex: env.YANDEX_URL || "http://localhost:8006",
      duckduckgo: env.DUCKDUCKGO_URL || "http://localhost:8007",
    },
    corsOrigin: !cors ? false : cors === "*" ? true : cors.split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean),
    jobs: {
      concurrency: int(env.JOB_CONCURRENCY, 2),
      pageDelayMs: int0(env.JOB_PAGE_DELAY_MS, 1000),
      maxItems: int(env.JOB_MAX_ITEMS, 50_000),
      maxInputs: int(env.JOB_MAX_INPUTS, 1000),
      maxActivePerKey: int(env.JOB_MAX_ACTIVE_PER_KEY, 5),
      retentionHours: int(env.JOB_RETENTION_HOURS, 72),
      retries: int0(env.JOB_RETRIES, 3),
      retryBaseMs: int0(env.JOB_RETRY_BASE_MS, 2000),
      pollMs: int(env.JOB_POLL_MS, 500),
    },
    webhooks: {
      secret: env.WEBHOOK_SECRET || undefined,
      allowPrivate: bool(env.WEBHOOK_ALLOW_PRIVATE),
      retries: int0(env.WEBHOOK_RETRIES, 3),
      retryBaseMs: int0(env.WEBHOOK_RETRY_BASE_MS, 5000),
      timeoutMs: int(env.WEBHOOK_TIMEOUT_MS, 10_000),
    },
    accounts: {
      mongoUri,
      mongoDb: env.MONGODB_DB?.trim() || "social_scraper",
      encryptionSecret,
      codeTtlMin: int(env.KEYS_CODE_TTL_MIN, 10),
      brevo: {
        apiKey: brevoKey,
        senderEmail: env.BREVO_SENDER_EMAIL?.trim() || undefined,
        senderName: env.BREVO_SENDER_NAME?.trim() || "Social Scraper API",
        apiUrl: env.BREVO_API_URL?.trim() || "https://api.brevo.com",
      },
      logCodes: !brevoKey && env.NODE_ENV !== "production",
    },
    downloads: {
      linkTtlMin: int(env.DOWNLOAD_LINK_TTL_MIN, 30),
      maxBytes: int(env.DOWNLOAD_MAX_BYTES, 2 * 1024 ** 3),
      maxConcurrent: int(env.DOWNLOAD_MAX_CONCURRENT, 3),
      timeoutMs: int(env.DOWNLOAD_TIMEOUT_MS, 30 * 60_000),
      ffmpegPath: env.FFMPEG_PATH?.trim() || "ffmpeg",
      ytdlpPath: env.YTDLP_PATH?.trim() || venvTool("yt-dlp") || "yt-dlp",
      maxYtdlp: int(env.DOWNLOAD_MAX_YTDLP, 4),
      youtubeProxy: env.YOUTUBE_PROXY?.trim() || undefined,
      youtubeCookies: parseCookies(env.YOUTUBE_COOKIES, "YOUTUBE_COOKIES"),
      tokenSecret:
        env.DOWNLOAD_TOKEN_SECRET?.trim() ||
        (encryptionSecret ? createHash("sha256").update(`download-links:${encryptionSecret}`).digest("hex") : undefined),
      extraAllowedHosts: (env.DOWNLOAD_ALLOWED_HOSTS_EXTRA ?? "").split(",").map((h) => h.trim()).filter(Boolean),
    },
  };
}
