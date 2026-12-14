import { Redis } from "ioredis";

export interface Cache {
  readonly kind: "redis" | "memory" | "off";
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  close(): Promise<void>;
}

/** Bounded in-memory cache: oldest entry goes first once maxEntries is reached. */
export class MemoryCache implements Cache {
  readonly kind = "memory" as const;
  private readonly store = new Map<string, { value: string; expires: number }>();

  constructor(private readonly maxEntries = 5000) {}

  async get(key: string): Promise<string | undefined> {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expires <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    // refresh recency: Map keeps insertion order, so re-insert at the end
    this.store.delete(key);
    this.store.set(key, hit);
    return hit.value;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    this.store.delete(key);
    this.store.set(key, { value, expires: Date.now() + ttlSeconds * 1000 });
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  async close(): Promise<void> {
    this.store.clear();
  }
}

export class RedisCache implements Cache {
  readonly kind = "redis" as const;
  constructor(private readonly redis: Redis, private readonly prefix = "cache:") {}

  async get(key: string): Promise<string | undefined> {
    try {
      return (await this.redis.get(this.prefix + key)) ?? undefined;
    } catch {
      return undefined; // a cache outage must never fail the request
    }
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    try {
      await this.redis.set(this.prefix + key, value, "EX", ttlSeconds);
    } catch {
      /* ignore: see get() */
    }
  }

  async close(): Promise<void> {
    /* the shared connection is closed by the app */
  }
}

export class NoCache implements Cache {
  readonly kind = "off" as const;
  async get(): Promise<undefined> {
    return undefined;
  }
  async set(): Promise<void> {}
  async close(): Promise<void> {}
}
