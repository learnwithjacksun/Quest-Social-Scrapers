import type { Cache } from "./cache.js";
import { ApiError } from "./errors.js";
import { cacheTtlFor } from "./platforms.js";
import type { Upstream } from "./upstream.js";

export type CacheStatus = "HIT" | "MISS" | "BYPASS";

export interface ScrapeOptions {
  /** Skip the cache read (the answer is still cached). */
  bypassCache?: boolean;
  /** false: neither read nor write the cache (background jobs, which page through a lot). */
  cache?: boolean;
}

export interface ScrapeResult {
  body: string;
  cache: CacheStatus;
}

/**
 * The one way to call a scraper: cache lookup, then a shared in-flight
 * request (identical concurrent calls scrape once), then cache write.
 * Used by both the pass-through routes and the unified routes, so they share
 * one cache.
 */
export class ScrapeService {
  private readonly inflight = new Map<string, Promise<string>>();

  constructor(
    private readonly upstreams: Map<string, Upstream>,
    private readonly cache: Cache,
  ) {}

  has(platform: string): boolean {
    return this.upstreams.has(platform);
  }

  async get(
    platform: string,
    path: string,
    params: URLSearchParams | Record<string, string | undefined>,
    opts: ScrapeOptions = {},
  ): Promise<ScrapeResult> {
    const upstream = this.upstreams.get(platform);
    if (!upstream) throw new ApiError("scraper_unavailable", `No scraper configured for ${platform}`, platform);

    const query =
      params instanceof URLSearchParams
        ? new URLSearchParams(params)
        : new URLSearchParams(
            Object.entries(params).filter((e): e is [string, string] => e[1] !== undefined && e[1] !== ""),
          );
    query.sort();
    const key = `${platform}${path}?${query.toString()}`;
    return this.cached(key, cacheTtlFor(path), () => upstream.get(path, query), opts);
  }

  /**
   * What get() does around any producer of a string: cache lookup, then one shared in-flight
   * `load` for identical concurrent calls, then cache write (for `ttlSeconds`).
   */
  async cached(key: string, ttlSeconds: number, load: () => Promise<string>, opts: ScrapeOptions = {}): Promise<ScrapeResult> {
    const useCache = opts.cache !== false;
    if (useCache && !opts.bypassCache) {
      const cached = await this.cache.get(key);
      if (cached !== undefined) return { body: cached, cache: "HIT" };
    }

    let pending = this.inflight.get(key);
    if (!pending) {
      pending = load().finally(() => this.inflight.delete(key));
      this.inflight.set(key, pending);
    }
    const body = await pending;
    if (useCache) await this.cache.set(key, body, ttlSeconds);
    return { body, cache: opts.bypassCache ? "BYPASS" : "MISS" };
  }

  /** get() + JSON.parse, for callers that reshape the answer. */
  async getJson<T = unknown>(
    platform: string,
    path: string,
    params: Record<string, string | undefined>,
    opts: ScrapeOptions = {},
  ): Promise<{ data: T; cache: CacheStatus }> {
    const { body, cache } = await this.get(platform, path, params, opts);
    try {
      return { data: JSON.parse(body) as T, cache };
    } catch {
      throw new ApiError("upstream_error", `The ${platform} scraper returned invalid JSON`, platform);
    }
  }
}

export function wantsFresh(headers: Record<string, unknown>): boolean {
  return /no-cache|no-store/i.test(String(headers["cache-control"] ?? ""));
}
