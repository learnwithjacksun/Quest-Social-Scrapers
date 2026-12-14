import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import RedisMock from "ioredis-mock";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { MemoryCache } from "../src/cache.js";
import { loadConfig } from "../src/config.js";
import { toCsv } from "../src/jobs/csv.js";
import { type JobStore, MemoryJobStore, RedisJobStore } from "../src/jobs/store.js";

// ---- a fake TikTok + X scraper ------------------------------------------------------------
// /videos/comments: 95 comments, 40 per page (cursor = offset), with one id repeated
// across a page boundary like real platforms sometimes do.
const TOTAL = 95;
const PER_PAGE = 40;
let failNext = 0; // answer 502 to this many requests
let hits: string[] = [];

function comments(offset: number) {
  const ids = Array.from({ length: Math.min(PER_PAGE, TOTAL - offset) }, (_, i) => offset + i);
  if (offset > 0) ids.unshift(offset - 1); // the overlap
  return {
    video_id: "v1",
    total_count: TOTAL,
    comments: ids.map((n) => ({ id: `c${n}`, video_id: "v1", text: `comment ${n}`, user: { id: `u${n}`, username: `user${n}` }, like_count: n })),
    next_cursor: offset + PER_PAGE < TOTAL ? String(offset + PER_PAGE) : null,
    has_more: offset + PER_PAGE < TOTAL,
  };
}

let scraper: Server;
let scraperUrl: string;
const webhookCalls: { headers: Record<string, string | string[] | undefined>; body: string }[] = [];
let webhookServer: Server;
let webhookUrl: string;

beforeAll(async () => {
  scraper = createServer((req, res) => {
    const url = new URL(req.url!, "http://x");
    hits.push(req.url!);
    res.setHeader("content-type", "application/json");
    if (failNext > 0) {
      failNext--;
      return res.writeHead(502).end('{"error":"tiktok blocked the request, retry later: 403"}');
    }
    if (url.pathname === "/videos/comments") return res.end(JSON.stringify(comments(Number(url.searchParams.get("cursor") ?? 0))));
    if (url.pathname === "/users/profile") {
      const user = url.searchParams.get("user")!;
      if (user === "ghost") return res.writeHead(404).end('{"error":"user not found"}');
      const name = user.replace(/^https:\/\/x\.com\//, "");
      return res.end(JSON.stringify({ id: `id-${name}`, username: name, stats: { follower_count: 10 }, user: { id: `id-${name}`, username: name } }));
    }
    res.writeHead(404).end('{"error":"no such route"}');
  });
  await new Promise<void>((r) => scraper.listen(0, "127.0.0.1", r));
  scraperUrl = `http://127.0.0.1:${(scraper.address() as AddressInfo).port}`;

  webhookServer = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      webhookCalls.push({ headers: req.headers, body });
      res.writeHead(webhookCalls.length === 1 && body.includes('"fail-first"') ? 500 : 204).end();
    });
  });
  await new Promise<void>((r) => webhookServer.listen(0, "127.0.0.1", r));
  webhookUrl = `http://127.0.0.1:${(webhookServer.address() as AddressInfo).port}/hook`;
});

afterAll(async () => {
  await new Promise<void>((r) => scraper.close(() => r()));
  await new Promise<void>((r) => webhookServer.close(() => r()));
});

const KEY = { "x-api-key": "sk_a" };
const OTHER = { "x-api-key": "sk_b" };

async function makeApp(env: Record<string, string> = {}, jobStore?: JobStore) {
  const config = loadConfig({
    API_KEYS: "alice:sk_a,bob:sk_b",
    RATE_LIMIT_MAX: "10000",
    TIKTOK_URL: scraperUrl,
    TWITTER_URL: scraperUrl,
    JOB_PAGE_DELAY_MS: "0",
    JOB_RETRY_BASE_MS: "1",
    JOB_POLL_MS: "20",
    WEBHOOK_ALLOW_PRIVATE: "true",
    WEBHOOK_SECRET: "s3cret",
    WEBHOOK_RETRY_BASE_MS: "1",
    ...env,
  });
  return buildApp(config, { cache: new MemoryCache(100), logger: false, ...(jobStore ? { jobStore } : {}) });
}

async function create(app: FastifyInstance, body: object, headers = KEY) {
  return app.inject({ method: "POST", url: "/v1/jobs", headers, payload: body });
}
const status = async (app: FastifyInstance, id: string, headers = KEY) =>
  (await app.inject({ url: `/v1/jobs/${id}`, headers })).json();
const allResults = async (app: FastifyInstance, id: string) =>
  (await app.inject({ url: `/v1/jobs/${id}/results?limit=1000`, headers: KEY })).json().items;

describe("background jobs", () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    hits = [];
    failNext = 0;
    webhookCalls.length = 0;
    app = await makeApp();
    return () => app.close();
  });

  it("pages through comments up to the limit", async () => {
    const res = await create(app, { type: "comments", platform: "tiktok", id: "v1", limit: 50 });
    expect(res.statusCode).toBe(202);
    const job = res.json();
    expect(job).toMatchObject({ type: "comments", status: "queued", platform: "tiktok", target: "v1", limit: 50 });
    expect(job.links.results).toBe(`/v1/jobs/${job.id}/results`);

    await app.jobRunner.idle();
    const done = await status(app, job.id);
    expect(done).toMatchObject({ status: "completed", stop_reason: "limit_reached", progress: { items: 50, pages: 2, platform_total: 95 } });
    expect(done.finished_at).toBeTruthy();

    const page = (await app.inject({ url: `/v1/jobs/${job.id}/results?offset=40&limit=20`, headers: KEY })).json();
    expect(page).toMatchObject({ total: 50, offset: 40, count: 10, next_offset: null });
    expect(page.items[0]).toMatchObject({ platform: "tiktok", id: "c40", post_id: "v1" });
  });

  it("stops at the last page, without duplicates", async () => {
    const job = (await create(app, { type: "comments", platform: "tiktok", id: "v1", limit: 500 })).json();
    await app.jobRunner.idle();
    expect(await status(app, job.id)).toMatchObject({ status: "completed", stop_reason: "no_more_pages", progress: { items: 95, pages: 3 } });
    const ids = (await allResults(app, job.id)).map((c: any) => c.id);
    expect(new Set(ids).size).toBe(95);
    expect(hits.filter((h) => h.startsWith("/videos/comments"))).toEqual([
      "/videos/comments?video=v1",
      "/videos/comments?cursor=40&video=v1",
      "/videos/comments?cursor=80&video=v1",
    ]);
  });

  it("accepts a link instead of platform + id", async () => {
    const job = (
      await create(app, { type: "comments", url: "https://www.tiktok.com/@a/video/v1", limit: 5 })
    ).json();
    expect(job).toMatchObject({ platform: "tiktok", target: "https://www.tiktok.com/@a/video/v1" });
  });

  it("retries a failing page, then carries on", async () => {
    failNext = 2;
    const job = (await create(app, { type: "comments", platform: "tiktok", id: "v1", limit: 45 })).json();
    await app.jobRunner.idle();
    expect(await status(app, job.id)).toMatchObject({ status: "completed", progress: { items: 45 } });
  });

  it("fails after the retries run out, keeping what it collected, and tells the webhook", async () => {
    const job = (
      await create(app, { type: "comments", platform: "tiktok", id: "v1", limit: 500, webhook: webhookUrl })
    ).json();
    // let the first page through, then break the platform
    const origPush = hits.push.bind(hits);
    hits.push = (...urls: string[]) => {
      if (urls.some((u) => u.includes("cursor=40"))) failNext = 99;
      return origPush(...urls);
    };
    await app.jobRunner.idle();
    hits.push = origPush;

    const done = await status(app, job.id);
    expect(done).toMatchObject({ status: "failed", error: { code: "platform_blocked" }, progress: { items: 40 } });
    expect((await allResults(app, job.id)).length).toBe(40);

    expect(webhookCalls).toHaveLength(1);
    const payload = JSON.parse(webhookCalls[0]!.body);
    expect(payload).toMatchObject({ event: "job.failed", job: { id: job.id, status: "failed" } });
    expect(done.webhook).toMatchObject({ status: "delivered", attempts: 1 });
  });

  it("signs webhooks so receivers can verify them", async () => {
    const job = (await create(app, { type: "comments", platform: "tiktok", id: "v1", limit: 1, webhook: webhookUrl })).json();
    await app.jobRunner.idle();
    const call = webhookCalls[0]!;
    expect(call.headers["x-event"]).toBe("job.completed");
    expect(call.headers["x-job-id"]).toBe(job.id);
    const expected = createHmac("sha256", "s3cret").update(`${call.headers["x-timestamp"]}.${call.body}`).digest("hex");
    expect(call.headers["x-signature"]).toBe(`sha256=${expected}`);
  });

  it("refuses webhooks to private addresses unless allowed", async () => {
    const strict = await makeApp({ WEBHOOK_ALLOW_PRIVATE: "false" });
    for (const hook of ["http://127.0.0.1:9/x", "http://localhost/x", "http://10.0.0.5/x", "http://[::1]/x", "ftp://example.com/x"]) {
      const res = await create(strict, { type: "comments", platform: "tiktok", id: "v1", webhook: hook });
      expect(res.statusCode, hook).toBe(400);
    }
    await strict.close();
  });

  it("bulk profiles: usernames and links from different platforms, failures recorded per input", async () => {
    const res = await create(app, {
      type: "profiles",
      platform: "tiktok",
      inputs: ["nasa", "ghost", "https://x.com/esa", "nasa"],
    });
    const job = res.json();
    expect(job).toMatchObject({ inputs_count: 3, limit: 3 }); // duplicate dropped
    await app.jobRunner.idle();
    expect(await status(app, job.id)).toMatchObject({
      status: "completed",
      stop_reason: "all_inputs_done",
      progress: { items: 3, inputs_done: 3, inputs_failed: 1 },
    });
    const items = await allResults(app, job.id);
    expect(items.map((i: any) => [i.input, i.platform, i.ok])).toEqual([
      ["nasa", "tiktok", true],
      ["ghost", "tiktok", false],
      ["https://x.com/esa", "twitter", true],
    ]);
    expect(items[0].data).toMatchObject({ platform: "tiktok", username: "nasa" });
    expect(items[1].error).toMatchObject({ code: "not_found" });
  });

  it("cancels a running job, keeping partial results; deleting a finished job removes it", async () => {
    const slow = await makeApp({ JOB_PAGE_DELAY_MS: "200" });
    const job = (await create(slow, { type: "comments", platform: "tiktok", id: "v1", limit: 500 })).json();
    for (let i = 0; i < 50 && (await status(slow, job.id)).progress.pages < 1; i++) await new Promise((r) => setTimeout(r, 10));

    const del = await slow.inject({ method: "DELETE", url: `/v1/jobs/${job.id}`, headers: KEY });
    expect(del.statusCode).toBe(202);
    expect(del.json().cancel_requested).toBe(true);
    await slow.jobRunner.idle();
    const cancelled = await status(slow, job.id);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.progress.items).toBeGreaterThan(0);
    expect(cancelled.progress.items).toBeLessThan(95);

    expect((await slow.inject({ method: "DELETE", url: `/v1/jobs/${job.id}`, headers: KEY })).statusCode).toBe(204);
    expect((await slow.inject({ url: `/v1/jobs/${job.id}`, headers: KEY })).statusCode).toBe(404);
    await slow.close();
  });

  it("resumes after a restart from where it stopped", async () => {
    const store = new MemoryJobStore();
    const first = await makeApp({ JOB_PAGE_DELAY_MS: "150" }, store);
    const job = (await create(first, { type: "comments", platform: "tiktok", id: "v1", limit: 500 })).json();
    for (let i = 0; i < 50 && (await status(first, job.id)).progress.pages < 1; i++) await new Promise((r) => setTimeout(r, 10));
    await first.close(); // graceful shutdown: the job pauses after its current page

    const paused = await store.get(job.id);
    expect(paused).toMatchObject({ status: "queued", cursor: "40" });

    hits = [];
    const second = await makeApp({}, store);
    await second.ready();
    await second.jobRunner.idle();
    expect(await status(second, job.id)).toMatchObject({ status: "completed", progress: { items: 95 } });
    expect(hits[0]).toBe("/videos/comments?cursor=40&video=v1"); // didn't start over
    const ids = (await allResults(second, job.id)).map((c: any) => c.id);
    expect(new Set(ids).size).toBe(95);
    await second.close();
  });

  it("jobs are private to the API key that made them", async () => {
    const job = (await create(app, { type: "comments", platform: "tiktok", id: "v1", limit: 1 })).json();
    expect((await app.inject({ url: `/v1/jobs/${job.id}`, headers: OTHER })).statusCode).toBe(404);
    expect((await app.inject({ url: `/v1/jobs/${job.id}/results`, headers: OTHER })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `/v1/jobs/${job.id}`, headers: OTHER })).statusCode).toBe(404);
    expect((await app.inject({ url: "/v1/jobs", headers: OTHER })).json().jobs).toEqual([]);
    expect((await app.inject({ url: "/v1/jobs", headers: KEY })).json().jobs.map((j: any) => j.id)).toEqual([job.id]);
  });

  it("validates job requests", async () => {
    const bad = async (body: object, pattern: RegExp, code = "bad_request") => {
      const res = await create(app, body);
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
      expect(res.json().error.code).toBe(code);
      expect(res.json().error.message).toMatch(pattern);
    };
    await bad({ type: "everything" }, /type must be/);
    await bad({ type: "comments", platform: "tiktok" }, /Missing id/);
    await bad({ type: "comments", id: "v1" }, /Missing platform/);
    await bad({ type: "comments", platform: "tiktok", id: "v1", limit: 999999 }, /limit/);
    await bad({ type: "search", platform: "x", q: "a" }, /not available/, "not_supported");
    await bad({ type: "comments", url: "https://www.tiktok.com/@a" }, /profile/);
    await bad({ type: "profiles", inputs: [] }, /inputs/);
    await bad({ type: "profiles", inputs: ["nasa", "https://x.com/a"] }, /must be a link.*nasa/);
    await bad({ type: "comments", platform: "tiktok", id: "v1", webhook: "not a url" }, /webhook/);
  });

  it("limits active jobs per key", async () => {
    const tight = await makeApp({ JOB_MAX_ACTIVE_PER_KEY: "1", JOB_PAGE_DELAY_MS: "100" });
    expect((await create(tight, { type: "comments", platform: "tiktok", id: "v1", limit: 500 })).statusCode).toBe(202);
    const second = await create(tight, { type: "comments", platform: "tiktok", id: "v1", limit: 500 });
    expect(second.statusCode).toBe(429);
    expect(second.json().error.code).toBe("rate_limited");
    expect((await create(tight, { type: "comments", platform: "tiktok", id: "v1" }, OTHER)).statusCode).toBe(202);
    await tight.close();
  });

  it("downloads results as CSV and NDJSON", async () => {
    const job = (await create(app, { type: "comments", platform: "tiktok", id: "v1", limit: 3 })).json();
    await app.jobRunner.idle();

    const csv = await app.inject({ url: `/v1/jobs/${job.id}/results?format=csv`, headers: KEY });
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.headers["content-disposition"]).toContain(`${job.id}-comments.csv`);
    const lines = csv.body.replace(/^﻿/, "").trim().split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("author.username");
    expect(lines[1]).toContain("comment 0");

    const nd = await app.inject({ url: `/v1/jobs/${job.id}/results?format=ndjson`, headers: KEY });
    expect(nd.body.trim().split("\n").map((l) => JSON.parse(l).id)).toEqual(["c0", "c1", "c2"]);
  });

  it("documents the job routes", async () => {
    const spec = (await app.inject("/docs/json")).json();
    expect(spec.paths["/v1/jobs"].post.tags).toEqual(["Jobs"]);
    expect(spec.paths["/v1/jobs/{id}/results"].get).toBeTruthy();
  });
});

describe("Redis job store", () => {
  it("runs a job end to end", async () => {
    const store = new RedisJobStore(new (RedisMock as any)());
    const app = await makeApp({}, store);
    const job = (await create(app, { type: "comments", platform: "tiktok", id: "v1", limit: 60 })).json();
    await app.jobRunner.idle();
    expect(await status(app, job.id)).toMatchObject({ status: "completed", progress: { items: 60 } });
    const page = (await app.inject({ url: `/v1/jobs/${job.id}/results?offset=55&limit=10`, headers: KEY })).json();
    expect(page).toMatchObject({ total: 60, count: 5 });
    expect((await app.inject({ url: "/v1/jobs", headers: KEY })).json().jobs).toHaveLength(1);
    expect((await app.inject({ method: "DELETE", url: `/v1/jobs/${job.id}`, headers: KEY })).statusCode).toBe(204);
    expect(await store.get(job.id)).toBeUndefined();
    expect(await store.resultCount(job.id)).toBe(0);
    await app.close();
  });
});

describe("CSV", () => {
  it("flattens, escapes, and defuses spreadsheet formulas", () => {
    const csv = toCsv([
      { id: "1", text: 'say "hi", ok', author: { username: "a" }, tags: ["x", "y"], raw: { skip: 1 } },
      { id: "2", text: "=HYPERLINK(\"evil\")", author: null, extra: "new column" },
    ]);
    const lines = csv.replace(/^﻿/, "").trim().split("\r\n");
    expect(lines[0]).toBe("id,text,author.username,tags,author,extra");
    expect(lines[1]).toBe('1,"say ""hi"", ok",a,x | y,,');
    expect(lines[2]).toBe(`2,"'=HYPERLINK(""evil"")",,,,new column`);
  });
});
