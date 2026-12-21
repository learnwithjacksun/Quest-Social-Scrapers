import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { MemoryCache } from "../src/cache.js";
import { Catalog } from "../src/catalog/catalog.js";
import { loadConfig } from "../src/config.js";
import manifest from "../src/manifest.json" with { type: "json" };

let hits: { platform: string; url: string }[] = [];
const servers: Server[] = [];
const urls: Record<string, string> = {};

beforeAll(async () => {
  for (const platform of ["tiktok", "youtube", "twitter", "instagram", "threads", "yandex", "duckduckgo"]) {
    const server = createServer((req, res) => {
      hits.push({ platform, url: req.url! });
      const url = new URL(req.url!, "http://x");
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ path: url.pathname, query: Object.fromEntries(url.searchParams), next_cursor: "NEXT" }));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    servers.push(server);
    urls[platform] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
});
afterAll(() => Promise.all(servers.map((s) => new Promise<void>((r) => s.close(() => r())))));

const KEY = { "x-api-key": "sk_test" };

describe("catalog", () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    hits = [];
    app = await buildApp(
      loadConfig({
        API_KEYS: "sk_test",
        RATE_LIMIT_MAX: "1000",
        CORS_ORIGIN: "http://localhost:5173",
        TIKTOK_URL: urls.tiktok,
        YOUTUBE_URL: urls.youtube,
        TWITTER_URL: urls.twitter,
        INSTAGRAM_URL: urls.instagram,
        THREADS_URL: urls.threads,
        YANDEX_URL: urls.yandex,
        DUCKDUCKGO_URL: urls.duckduckgo,
      }),
      { cache: new MemoryCache(100), logger: false },
    );
    return () => app.close();
  });
  const get = (url: string) => app.inject({ url, headers: KEY });

  it("needs an API key", async () => {
    expect((await app.inject("/v1/catalog")).statusCode).toBe(401);
  });

  it("lists the 7 platforms with counts that match the scrapers", async () => {
    const { platforms } = (await get("/v1/catalog")).json();
    expect(platforms.map((p: any) => p.id)).toEqual(["tiktok", "youtube", "twitter", "instagram", "threads", "yandex", "duckduckgo"]);
    for (const p of platforms) {
      expect(p.action_count).toBe((manifest as any)[p.id].length);
      expect(p.categories.reduce((n: number, c: any) => n + c.action_count, 0)).toBe(p.action_count);
    }
    expect(platforms.find((p: any) => p.id === "twitter").unified).not.toContain("search");
  });

  it("lists a platform's actions by category; x works as an alias", async () => {
    const yt = (await get("/v1/catalog/youtube")).json();
    expect(yt.categories[0]).toMatchObject({ id: "search", label: "Search" });
    const all = yt.categories.flatMap((c: any) => c.actions);
    expect(all).toHaveLength(28);
    const search = all.find((a: any) => a.id === "search");
    expect(search).toMatchObject({
      endpoint: "/v1/youtube/search",
      paginated: true,
      unified: { route: "/v1/search", param: "q", from: "query" },
    });
    expect(search.params.find((p: any) => p.name === "query")).toMatchObject({ required: true, example: "lofi" });
    expect(search.params.find((p: any) => p.name === "country").example).toBeUndefined(); // optional: no example

    const x = (await get("/v1/catalog/x")).json();
    expect(x.id).toBe("twitter");
  });

  it("every required param has an example or a fixed list to pick from", () => {
    const missing: string[] = [];
    for (const p of new Catalog().platforms) {
      for (const c of p.categories) {
        for (const a of c.actions) {
          for (const param of a.params) {
            if (param.required && param.example === undefined) missing.push(`${p.id} ${a.id} ${param.name}`);
          }
        }
      }
    }
    // ids we can't discover without a login or a known item; the form leaves them empty
    expect(missing.sort()).toEqual(
      [
        "instagram locations.details location",
        "instagram locations.posts location",
        "tiktok ads.details ad",
        "tiktok ads.top.details ad",
        "tiktok collections.videos collection",
        "tiktok effects.details effect",
        "tiktok places.details place",
        "tiktok places.videos place",
        "tiktok videos.comment-replies comment_id",
        "twitter communities.details community",
        "twitter communities.tweets community",
        "twitter lists.details list",
        "twitter lists.tweets list",
        "youtube comments.replies cursor",
      ].sort(),
    );
  });

  it("marks actions that also have a unified route", async () => {
    const a = (await get("/v1/catalog/youtube/channels.details")).json();
    expect(a.unified).toEqual({ route: "/v1/profiles", param: "user", from: "channel" });
    const b = (await get("/v1/catalog/youtube/videos/transcript")).json(); // path form works too
    expect(b).toMatchObject({ id: "videos.transcript", unified: null });
  });

  it("unknown platforms and actions are 404s that say where to look", async () => {
    const p = await get("/v1/catalog/myspace");
    expect(p.statusCode).toBe(404);
    expect(p.json().error.message).toMatch(/tiktok, youtube/);
    const a = await get("/v1/catalog/youtube/teleport");
    expect(a.statusCode).toBe(404);
    expect(a.json().error.message).toMatch(/\/v1\/catalog\/youtube/);
  });

  it("GET /v1/run forwards exactly the action's params", async () => {
    const res = await get("/v1/run?platform=youtube&action=search&query=lofi&sort=popularity&api_key=sk_test");
    expect(res.statusCode).toBe(200);
    expect(hits).toEqual([{ platform: "youtube", url: "/search?query=lofi&sort=popularity" }]);
    expect(res.json()).toEqual({
      platform: "youtube",
      action: "search",
      endpoint: "/v1/youtube/search",
      params: { query: "lofi", sort: "popularity" },
      next_cursor: "NEXT",
      data: { path: "/search", query: { query: "lofi", sort: "popularity" }, next_cursor: "NEXT" },
    });
    expect(res.headers["x-platform"]).toBe("youtube");
  });

  it("POST /v1/run takes a JSON body; non-paginated actions have no next_cursor", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/run",
      headers: KEY,
      payload: { platform: "x", action: "users.profile", params: { user: "nasa" } },
    });
    expect(res.json()).toMatchObject({ platform: "twitter", action: "users.profile", params: { user: "nasa" } });
    expect(res.json().next_cursor).toBeUndefined();
    expect(hits[0]).toEqual({ platform: "twitter", url: "/users/profile?user=nasa" });
  });

  it("explains mistakes before calling the scraper", async () => {
    const cases: [string, RegExp][] = [
      ["/v1/run?action=search&query=a", /Missing platform/],
      ["/v1/run?platform=youtube&query=a", /Missing action/],
      ["/v1/run?platform=youtube&action=search", /Missing required param.*query/],
      ["/v1/run?platform=youtube&action=search&query=a&sort=random", /sort must be one of: relevance, popularity/],
      ["/v1/run?platform=youtube&action=search&query=a&qeury=b", /Unknown param.*qeury.*Allowed: .*query/],
    ];
    for (const [url, pattern] of cases) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(400);
      expect(res.json().error.message, url).toMatch(pattern);
    }
    expect((await get("/v1/run?platform=youtube&action=nope&query=a")).statusCode).toBe(404);
    expect(hits).toHaveLength(0);
  });

  it("shares the cache with the platform routes", async () => {
    await get("/v1/youtube/search?query=lofi");
    const res = await get("/v1/run?platform=youtube&action=search&query=lofi");
    expect(res.headers["x-cache"]).toBe("HIT");
    expect(hits).toHaveLength(1);
  });

  it("lets the browser client read the response headers (CORS)", async () => {
    const res = await app.inject({
      url: "/v1/run?platform=youtube&action=search&query=lofi",
      headers: { ...KEY, origin: "http://localhost:5173" },
    });
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    const exposed = String(res.headers["access-control-expose-headers"]);
    for (const h of ["x-cache", "x-request-id", "x-ratelimit-remaining", "retry-after"]) expect(exposed).toContain(h);

    const preflight = await app.inject({
      method: "OPTIONS",
      url: "/v1/run",
      headers: { origin: "http://localhost:5173", "access-control-request-method": "POST", "access-control-request-headers": "x-api-key,content-type" },
    });
    expect(preflight.statusCode).toBe(204);
    expect(String(preflight.headers["access-control-allow-methods"])).toContain("DELETE");
  });

  it("documents the catalog routes", async () => {
    const spec = (await app.inject("/docs/json")).json();
    for (const p of ["/v1/catalog", "/v1/catalog/{platform}", "/v1/catalog/{platform}/{action}", "/v1/run"]) {
      expect(spec.paths[p], p).toBeTruthy();
    }
    expect(spec.paths["/v1/run"].post.tags).toEqual(["Catalog"]);
  });
});
