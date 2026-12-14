import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ApiError } from "../errors.js";

/**
 * A download link's token: what to download and for whom, signed, with an
 * expiry. The token is the only credential a /v1/download/:token link needs,
 * so it works as a plain browser link without exposing the API key.
 */
export interface DownloadTicket {
  /** Who it's for: the email of a self-serve key, or a static key's name (usage is counted on it). */
  owner: string;
  platform: string;
  /** Post link or id, as given to /v1/media. */
  ref: string;
  /** Item index, "all" (ZIP) or "audio". */
  item: number | "all" | "audio";
  quality: string | null;
  format: string | null;
}

export class DownloadTokens {
  private readonly secret: Buffer;
  readonly ephemeral: boolean;

  constructor(secret: string | undefined, private readonly ttlMin: number) {
    this.ephemeral = !secret;
    this.secret = secret ? Buffer.from(secret) : randomBytes(32);
  }

  get ttlSeconds() {
    return this.ttlMin * 60;
  }

  sign(t: DownloadTicket, now = Date.now()): { token: string; expires_at: string } {
    const exp = Math.floor(now / 1000) + this.ttlSeconds;
    const body = Buffer.from(JSON.stringify({ o: t.owner, p: t.platform, r: t.ref, i: t.item, q: t.quality, f: t.format, e: exp })).toString("base64url");
    return { token: `${body}.${this.mac(body)}`, expires_at: new Date(exp * 1000).toISOString() };
  }

  verify(token: string, now = Date.now()): DownloadTicket {
    const [body, mac] = token.split(".");
    if (!body || !mac) throw new ApiError("unauthorized", "Not a valid download link");
    const expected = Buffer.from(this.mac(body));
    const got = Buffer.from(mac);
    if (expected.length !== got.length || !timingSafeEqual(expected, got)) throw new ApiError("unauthorized", "Not a valid download link");
    let p: { o: string; p: string; r: string; i: DownloadTicket["item"]; q: string | null; f: string | null; e: number };
    try {
      p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    } catch {
      throw new ApiError("unauthorized", "Not a valid download link");
    }
    if (p.e * 1000 < now) throw new ApiError("unauthorized", "This download link expired. Get fresh links from /v1/media.");
    return { owner: p.o, platform: p.p, ref: p.r, item: p.i, quality: p.q, format: p.f };
  }

  private mac(body: string) {
    return createHmac("sha256", this.secret).update(body).digest("base64url");
  }
}
