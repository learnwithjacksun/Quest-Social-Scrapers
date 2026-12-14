import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { MemoryCache } from "../src/cache.js";
import { loadConfig } from "../src/config.js";

const fixture = (platform: string, name: string): unknown => {
  const path = new URL(`./fixtures/${platform}/${name}.json`, import.meta.url);
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")).response : undefined;
};

/** path -> fixture name, per platform (what each fake scraper answers). */
const ROUTES: Record<string, Record<string, string>> = {
  tiktok: { "/users/profile": "profile", "/users/videos": "user_posts", "/videos/details": "post", "/videos/comments": "comments" },
  youtube: { "/channels/details": "profile", "/channels/videos": "user_posts", "/videos/details": "post", "/videos/comments": "comments", "/search": "search" },
  twitter: { "/users/profile": "profile", "/tweets/details": "post" },
  instagram: { "/users/profile": "profile", "/users/posts": "user_posts", "/posts/comments": "comments", "/search/keywords": "search" },
  threads: { "/users/profile": "profile", "/users/threads": "user_posts", "/posts/details": "post", "/posts/replies": "comments", "/search/posts": "search" },
};

const servers: Server[] = [];
const urls: Record<string, string> = {};
let hits: { platform: string; url: string }[] = [];

beforeAll(async () => {
  for (const platform of Object.keys(ROUTES)) {
    const server = createServer((req, res) => {
      const url = new URL(req.url!, "http://x");
      hits.push({ platform, url: req.url! });
      res.setHeader("content-type", "application/json");
      if (url.searchParams.get("user") === "ghost") return res.writeHead(404).end('{"error":"user not found"}');
      const name = ROUTES[platform]![url.pathname];
      const body = name ? fixture(platform, name) : undefined;
      if (!body) return res.writeHead(502).end(`{"error":"${platform} blocked the request, retry later"}`);
      res.end(JSON.stringify(body));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    servers.push(server);
    urls[platform] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
});

afterAll(() => Promise.all(servers.map((s) => new Promise<void>((r) => s.close(() => r())))));

const KEY = { "x-api-key": "sk_test" };

describe("unified routes", () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    hits = [];
    app = await buildApp(
      loadConfig({
        API_KEYS: "sk_test",
        RATE_LIMIT_MAX: "1000",
        TIKTOK_URL: urls.tiktok,
        YOUTUBE_URL: urls.youtube,
        TWITTER_URL: urls.twitter,
        INSTAGRAM_URL: urls.instagram,
        THREADS_URL: urls.threads,
      }),
      { cache: new MemoryCache(100), logger: false },
    );
    return () => app.close();
  });

  const get = (url: string) => app.inject({ url, headers: KEY });

  it("needs an API key", async () => {
    expect((await app.inject("/v1/profiles?platform=tiktok&user=tiktok")).statusCode).toBe(401);
  });

  it("GET /v1/profiles: one platform -> a Profile, using the right scraper param", async () => {
    const res = await get("/v1/profiles?platform=youtube&user=nasa");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ platform: "youtube", username: "NASA", stats: { followers: expect.any(Number) } });
    expect(hits).toEqual([{ platform: "youtube", url: "/channels/details?channel=nasa" }]);
    expect(res.headers["x-platform"]).toBe("youtube");
  });

  it("GET /v1/profiles: x is an alias for twitter", async () => {
    const res = await get("/v1/profiles?platform=x&user=nasa");
    expect(res.json()).toMatchObject({ platform: "twitter", username: "NASA" });
  });

  it("GET /v1/profiles: several platforms -> {results}, one failure doesn't sink the rest", async () => {
    const res = await get("/v1/profiles?platform=tiktok,instagram,x&user=ghost");
    expect(res.statusCode).toBe(200);
    const { results } = res.json();
    expect(results.map((r: any) => [r.platform, r.ok])).toEqual([
      ["tiktok", false],
      ["instagram", false],
      ["twitter", false],
    ]);
    expect(results[0].error).toMatchObject({ code: "not_found" });

    const ok = (await get("/v1/profiles?platform=all&user=nasa")).json().results;
    expect(ok).toHaveLength(5);
    expect(ok.every((r: any) => r.ok && r.data.platform === r.platform)).toBe(true);
  });

  it("GET /v1/profiles?url=: platform comes from the link", async () => {
    const res = await get(`/v1/profiles?url=${encodeURIComponent("https://www.threads.com/@zuck")}`);
    expect(res.json()).toMatchObject({ platform: "threads", username: "zuck" });
    expect(hits[0]!.url).toBe(`/users/profile?user=${encodeURIComponent("https://www.threads.com/@zuck")}`);
  });

  it("GET /v1/profiles?url=<post link> uses the post's author", async () => {
    await get(`/v1/profiles?url=${encodeURIComponent("https://x.com/nasa/status/123")}`);
    expect(hits[0]).toEqual({ platform: "twitter", url: "/users/profile?user=nasa" });
  });

  it("GET /v1/posts by id and by url", async () => {
    const a = await get("/v1/posts?platform=youtube&id=kJQP7kiw5Fk");
    expect(a.json()).toMatchObject({ platform: "youtube", id: "kJQP7kiw5Fk", type: "video" });
    const b = await get(`/v1/posts?url=${encodeURIComponent("https://x.com/elonmusk/status/1585841080431321088")}`);
    expect(b.json()).toMatchObject({ platform: "twitter", text: "the bird is freed" });
  });

  it("GET /v1/posts refuses several platforms and profile links", async () => {
    expect((await get("/v1/posts?platform=tiktok,youtube&id=1")).json().error.code).toBe("bad_request");
    expect((await get("/v1/posts?platform=all&id=1")).json().error.code).toBe("bad_request");
    const r = await get(`/v1/posts?url=${encodeURIComponent("https://www.instagram.com/nasa/")}`);
    expect(r.statusCode).toBe(400);
    expect(r.json().error.message).toMatch(/profile/);
  });

  it("GET /v1/users/posts: a page of Posts; cursor is forwarded only where supported", async () => {
    const res = await get("/v1/users/posts?platform=tiktok&user=tiktok&cursor=123");
    const page = res.json();
    expect(page).toMatchObject({ platform: "tiktok", has_more: true, next_cursor: expect.any(String) });
    expect(page.items.length).toBe(page.count);
    expect(hits[0]!.url).toBe("/users/videos?cursor=123&user=tiktok");

    hits = [];
    await get("/v1/users/posts?platform=x&user=nasa&cursor=123");
    expect(hits[0]!.url).toBe("/users/tweets?user=nasa"); // the X scraper has no cursor
  });

  it("GET /v1/users/posts: cursor with several platforms is refused", async () => {
    const res = await get("/v1/users/posts?platform=tiktok,youtube&user=x&cursor=1");
    expect(res.statusCode).toBe(400);
  });

  it("GET /v1/posts/comments: a page of Comments", async () => {
    const res = await get("/v1/posts/comments?platform=youtube&id=kJQP7kiw5Fk");
    const page = res.json();
    expect(page).toMatchObject({ platform: "youtube", total: expect.any(Number) });
    expect(page.items[0]).toMatchObject({ platform: "youtube", post_id: "kJQP7kiw5Fk", author: { username: expect.any(String) } });
  });

  it("GET /v1/search: one platform, all platforms (X skipped), X alone refused", async () => {
    const one = await get("/v1/search?platform=youtube&q=lofi");
    expect(one.json().items.length).toBeGreaterThan(0);
    expect(hits[0]!.url).toBe("/search?query=lofi&type=video");

    const all = (await get("/v1/search?platform=all&q=lofi")).json().results;
    expect(all.map((r: any) => r.platform)).toEqual(["tiktok", "youtube", "instagram", "threads"]);

    const x = await get("/v1/search?platform=x&q=lofi");
    expect(x.statusCode).toBe(400);
    expect(x.json().error.code).toBe("not_supported");
  });

  it("validates inputs", async () => {
    expect((await get("/v1/profiles?user=nasa")).json().error.message).toMatch(/platform/);
    expect((await get("/v1/profiles?platform=tiktok")).json().error.message).toMatch(/user/);
    expect((await get("/v1/profiles?platform=myspace&user=a")).json().error.message).toMatch(/Unknown platform/);
    expect((await get(`/v1/profiles?url=${encodeURIComponent("https://example.com/a")}`)).json().error.code).toBe("not_supported");
    const mismatch = await get(`/v1/profiles?platform=tiktok&url=${encodeURIComponent("https://x.com/nasa")}`);
    expect(mismatch.json().error.message).toMatch(/twitter link/);
  });

  it("include_raw=true adds the scraper's answer", async () => {
    const res = (await get("/v1/profiles?platform=tiktok&user=tiktok&include_raw=true")).json();
    expect(res.raw).toEqual(fixture("tiktok", "profile"));
    expect((await get("/v1/profiles?platform=tiktok&user=tiktok")).json().raw).toBeUndefined();
  });

  it("shares the cache with the platform routes", async () => {
    await get("/v1/tiktok/users/profile?user=tiktok");
    const res = await get("/v1/profiles?platform=tiktok&user=tiktok");
    expect(res.headers["x-cache"]).toBe("HIT");
    expect(hits).toHaveLength(1);
  });

  it("GET /v1/resolve identifies links without scraping", async () => {
    const res = await get(`/v1/resolve?url=${encodeURIComponent("https://youtu.be/kJQP7kiw5Fk")}`);
    expect(res.json()).toMatchObject({ platform: "youtube", type: "post", id: "kJQP7kiw5Fk" });
    expect(res.json().links.post).toMatch(/^\/v1\/posts\?url=/);
    expect(hits).toHaveLength(0);
  });

  it("documents the unified routes", async () => {
    const spec = (await app.inject("/docs/json")).json();
    for (const p of ["/v1/profiles", "/v1/posts", "/v1/users/posts", "/v1/posts/comments", "/v1/search", "/v1/resolve"]) {
      expect(spec.paths[p]?.get?.tags).toEqual(["Unified"]);
    }
    expect(spec.components.schemas).toHaveProperty("Post");
  });
});
