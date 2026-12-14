import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** sk_live_ + 32 random bytes. */
export const newApiKey = () => `sk_live_${randomBytes(32).toString("base64url")}`;

/** What we show instead of the key: "sk_live_AbCd…". */
export const keyPrefix = (key: string) => key.slice(0, 12);

/** 6 digits, leading zeros kept. */
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Codes are hashed with their email, so one table of hashes can't be reused across emails. */
export const codeHash = (email: string, code: string) => sha256(`${email}:${code}`);

export const newSessionToken = () => `ss_${randomBytes(32).toString("base64url")}`;

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}
