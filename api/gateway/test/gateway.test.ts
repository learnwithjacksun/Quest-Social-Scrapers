import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { MemoryCache } from "../src/cache.js";
import { loadConfig, loadDotEnv } from "../src/config.js";
import type { Platform } from "../src/platforms.js";

/** A stand-in scraper that answers like the real ones do. */
let hits: string[] = [];
let fake: Server;
let fakeUrl: string;

const platforms: Platform[] = [
  {
    id: "tiktok",
    label: "TikTok",
    aliases: [],
    repo: "",
    endpoints: [
      {
        path: "/users/profile",
        title: "User Profile",
        description: "",
        params: [{ name: "user", required: true, type: "string" }],
      },
      { path: "/feed/trending", title: "Trending", description: "", params: [] },
    ],
  },
  {
    id: "twitter",
    label: "X (Twitter)",
    aliases: ["x"],
    repo: "",
    endpoints: [
      {
        path: "/users/profile",
        title: "User Profile",
        description: "",
        params: [{ name: "user", required: true, type: "string" }],
      },
    ],
  },
];

beforeAll(async () => {
  fake = createServer((req, res) => {
    hits.push(req.url!);
    const url = new URL(req.url!, "http://x");
    const user = url.searchParams.get("user");
    res.setHeader("content-type", "application/json");
    if (url.pathname === "/health") return res.end('{"status":"ok"}');
    if (user === "ghost") return res.writeHead(404).end('{"error":"user not found"}');
    if (user === "blocked") return res.writeHead(502).end('{"error":"tiktok blocked the request, retry later: 403"}');
    if (user === "bad") {
      return res.writeHead(400).end('{"error":"Invalid parameters: user: bad","errors":{"user":["bad"]}}');
    }
    if (user === "slow") return setTimeout(() => res.end('{"ok":true}'), 300);
    res.end(JSON.stringify({ path: url.pathname, query: Object.fromEntries(url.searchParams), émoji: "🎵" }));
  });
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
  fakeUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((r) => fake.close(() => r())));

async function makeApp(env: Record<string, string> = {}): Promise<FastifyInstance> {
  const config = loadConfig({
    API_KEYS: "alice:sk_test_alice,sk_test_two",
    TIKTOK_URL: fakeUrl,
    TWITTER_URL: fakeUrl,
    RATE_LIMIT_MAX: "1000",
    ...env,
  });
  return buildApp(config, { platforms, cache: new MemoryCache(100), logger: false });
}

const KEY = { "x-api-key": "sk_test_alice" };

describe("gateway", () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    hits = [];
    app = await makeApp();
    return () => app.close();
  });

  it(".env fills in what the real environment doesn't set, and never overrides it", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const file = join(mkdtempSync(join(tmpdir(), "envtest-")), ".env");
    writeFileSync(file, "MONGODB_URI=\nPORT=4000\nLOG_LEVEL=debug\n");
    const env: NodeJS.ProcessEnv = { MONGODB_URI: "mongodb://real", PORT: "5000" };
    loadDotEnv(file, env);
    expect(env).toMatchObject({ MONGODB_URI: "mongodb://real", PORT: "5000", LOG_LEVEL: "debug" });
  });

  it("refuses to start without keys unless auth is explicitly disabled", () => {
    expect(() => loadConfig({})).toThrow(/No way to authenticate/);
    // MongoDB alone is enough (accounts create their own keys)
    expect(loadConfig({ MONGODB_URI: "mongodb://x" }).accounts.mongoUri).toBe("mongodb://x");
    expect(() => loadConfig({ API_KEYS: "k", KEY_ENCRYPTION_SECRET: "short" })).toThrow(/at least 32/);
  });

  it("answers /ping with no key and without touching any scraper", async () => {
    const res = await app.inject("/ping");
    expect(res.json()).toMatchObject({ status: "ok" });
    expect((await app.inject({ method: "HEAD", url: "/ping" })).statusCode).toBe(200);
    expect(hits).toEqual([]);
  });

  it("rejects requests without a valid key", async () => {
    const none = await app.inject("/v1/tiktok/users/profile?user=nasa");
    expect(none.statusCode).toBe(401);
    expect(none.json().error.code).toBe("unauthorized");

    const wrong = await app.inject({ url: "/v1/tiktok/users/profile?user=nasa", headers: { "x-api-key": "nope" } });
    expect(wrong.statusCode).toBe(401);
    expect(hits).toEqual([]);
  });

  it("accepts the key as header, bearer token or query param, and never forwards it", async () => {
    const a = await app.inject({ url: "/v1/tiktok/users/profile?user=nasa", headers: KEY });
    const b = await app.inject({
      url: "/v1/tiktok/users/profile?user=nasa2",
      headers: { authorization: "Bearer sk_test_two" },
    });
    const c = await app.inject("/v1/tiktok/users/profile?user=nasa3&api_key=sk_test_alice");
    expect([a.statusCode, b.statusCode, c.statusCode]).toEqual([200, 200, 200]);
    expect(c.json().query).toEqual({ user: "nasa3" });
  });

  it("passes the scraper's JSON through unchanged, UTF-8 intact", async () => {
    const res = await app.inject({ url: "/v1/tiktok/users/profile?user=nasa&country=US", headers: KEY });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.headers["x-platform"]).toBe("tiktok");
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.json()).toEqual({ path: "/users/profile", query: { country: "US", user: "nasa" }, émoji: "🎵" });
  });

  it("serves aliases (/v1/x → twitter scraper)", async () => {
    const res = await app.inject({ url: "/v1/x/users/profile?user=nasa", headers: KEY });
    expect(res.statusCode).toBe(200);
    expect(res.headers["x-platform"]).toBe("twitter");
  });

  it("checks required params before calling the scraper", async () => {
    const res = await app.inject({ url: "/v1/tiktok/users/profile", headers: KEY });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatchObject({ code: "bad_request", platform: "tiktok" });
    expect(res.json().error.message).toMatch(/user/);
    expect(hits).toEqual([]);
  });

  it("maps scraper errors to the shared error shape", async () => {
    const cases = [
      ["ghost", 404, "not_found"],
      ["blocked", 502, "platform_blocked"],
      ["bad", 400, "bad_request"],
    ] as const;
    for (const [user, status, code] of cases) {
      const res = await app.inject({ url: `/v1/tiktok/users/profile?user=${user}`, headers: KEY });
      expect(res.statusCode).toBe(status);
      expect(res.json().error).toMatchObject({ code, platform: "tiktok" });
      expect(res.json().error.request_id).toBeTruthy();
    }
    const bad = await app.inject({ url: "/v1/tiktok/users/profile?user=bad", headers: KEY });
    expect(bad.json().error.details).toEqual({ user: ["bad"] });
  });

  it("caches successes (param order does not matter) and can be bypassed", async () => {
    const first = await app.inject({ url: "/v1/tiktok/users/profile?user=nasa&country=US", headers: KEY });
    const second = await app.inject({ url: "/v1/tiktok/users/profile?country=US&user=nasa", headers: KEY });
    expect(first.headers["x-cache"]).toBe("MISS");
    expect(second.headers["x-cache"]).toBe("HIT");
    expect(second.body).toBe(first.body);
    expect(hits).toHaveLength(1);

    const fresh = await app.inject({
      url: "/v1/tiktok/users/profile?user=nasa&country=US",
      headers: { ...KEY, "cache-control": "no-cache" },
    });
    expect(fresh.headers["x-cache"]).toBe("BYPASS");
    expect(hits).toHaveLength(2);
  });

  it("does not cache errors", async () => {
    await app.inject({ url: "/v1/tiktok/users/profile?user=ghost", headers: KEY });
    await app.inject({ url: "/v1/tiktok/users/profile?user=ghost", headers: KEY });
    expect(hits).toHaveLength(2);
  });

  it("shares one scrape between identical concurrent requests", async () => {
    const reqs = Array.from({ length: 5 }, () =>
      app.inject({ url: "/v1/tiktok/users/profile?user=slow", headers: KEY }),
    );
    const results = await Promise.all(reqs);
    expect(results.every((r) => r.statusCode === 200)).toBe(true);
    expect(hits).toHaveLength(1);
  });

  it("returns route_not_found for unknown endpoints", async () => {
    const res = await app.inject({ url: "/v1/tiktok/nope", headers: KEY });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("route_not_found");
  });

  it("reports scrapers that are down", async () => {
    const down = await makeApp({ TIKTOK_URL: "http://127.0.0.1:1" });
    const res = await down.inject({ url: "/v1/tiktok/users/profile?user=nasa", headers: KEY });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("scraper_unavailable");

    const health = await down.inject("/health");
    expect(health.json()).toMatchObject({ status: "degraded", scrapers: { tiktok: { ok: false }, twitter: { ok: true } } });
    await down.close();
  });

  it("times out slow scrapers", async () => {
    const impatient = await makeApp({ UPSTREAM_TIMEOUT_MS: "50" });
    const res = await impatient.inject({ url: "/v1/tiktok/users/profile?user=slow", headers: KEY });
    expect(res.statusCode).toBe(504);
    expect(res.json().error.code).toBe("upstream_timeout");
    await impatient.close();
  });

  it("rate-limits per API key", async () => {
    const limited = await makeApp({ RATE_LIMIT_MAX: "2" });
    const call = (key: string) =>
      limited.inject({ url: "/v1/tiktok/feed/trending", headers: { "x-api-key": key } });
    expect((await call("sk_test_alice")).statusCode).toBe(200);
    expect((await call("sk_test_alice")).statusCode).toBe(200);
    const third = await call("sk_test_alice");
    expect(third.statusCode).toBe(429);
    expect(third.json().error.code).toBe("rate_limited");
    expect(third.headers["retry-after"]).toBeTruthy();
    expect((await call("sk_test_two")).statusCode).toBe(200); // separate bucket
    await limited.close();
  });

  it("publishes OpenAPI docs with every route, aliases hidden", async () => {
    const res = await app.inject("/docs/json");
    expect(res.statusCode).toBe(200);
    const spec = res.json();
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining(["/v1/tiktok/users/profile", "/v1/twitter/users/profile", "/v1/platforms"]),
    );
    expect(spec.paths["/v1/x/users/profile"]).toBeUndefined();
    expect(spec.paths["/v1/tiktok/users/profile"].get.parameters[0]).toMatchObject({ name: "user", required: true });
  });
});
