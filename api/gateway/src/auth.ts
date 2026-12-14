import { createHash } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { AccountsService, Caller } from "./accounts/service.js";
import type { ApiKey } from "./config.js";
import { ApiError } from "./errors.js";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

declare module "fastify" {
  interface FastifyRequest {
    /**
     * Who is calling: the account's email, or the name of a static API_KEYS
     * key. Rate limits and job ownership are keyed on it.
     */
    apiKeyName?: string;
    /** Set for accounts (MongoDB), whether by API key or signed-in session. */
    account?: Caller;
  }
}

/**
 * Two kinds of credential, both sent as headers (no cookies, so the web app
 * works from any domain, including Safari on iOS):
 *   - an API key: static API_KEYS (admin / development) or an account's key, as
 *     `X-API-Key: <key>`, `Authorization: Bearer <key>` or `?api_key=<key>`
 *   - the web app's session token (`ss_...`), only as `Authorization: Bearer`
 *
 * Static keys are looked up by hash, so comparison time does not depend on
 * how much of a guessed key matches.
 */
export function makeAuthHook(keys: ApiKey[], disabled: boolean, accounts?: AccountsService) {
  const byHash = new Map(keys.map((k) => [sha256(k.key), k.name]));

  return async function authenticate(req: FastifyRequest): Promise<void> {
    if (disabled) return;

    const token = sessionToken(req);
    if (token) {
      const account = accounts ? await accounts.session(token) : null;
      if (!account) throw new ApiError("unauthorized", "Your sign-in expired. Sign in again.");
      req.apiKeyName = account.email;
      req.account = account;
      return;
    }

    const provided = extractKey(req);
    if (!provided) {
      throw new ApiError("unauthorized", "Missing API key: send it in the X-API-Key header (or Authorization: Bearer <key>).");
    }
    const name = byHash.get(sha256(provided));
    if (name) {
      req.apiKeyName = name;
      return;
    }
    const account = accounts ? await accounts.resolve(provided) : null;
    if (!account) throw new ApiError("unauthorized", "Invalid or revoked API key");
    req.apiKeyName = account.email;
    req.account = account;
  };
}

/** A session token is only accepted from the Authorization header, never a URL (URLs get logged). */
export function sessionToken(req: FastifyRequest): string | undefined {
  const auth = req.headers.authorization;
  const value = auth?.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  return value.startsWith("ss_") ? value : undefined;
}

export function extractKey(req: FastifyRequest): string | undefined {
  const header = req.headers["x-api-key"];
  if (typeof header === "string" && header.trim()) return header.trim();

  const auth = req.headers.authorization;
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim() || undefined;

  const q = (req.query as Record<string, unknown> | undefined)?.api_key;
  return typeof q === "string" && q.trim() ? q.trim() : undefined;
}
