import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { MongoClient } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { MemoryCache } from "../src/cache.js";
import { loadConfig } from "../src/config.js";

// MongoDB 8 needs a newer Visual C++ runtime than some Windows machines have; 7.0 runs everywhere.
const MONGO_VERSION = "7.0.14";

let mongo: MongoMemoryServer;
let mongoUri: string;
let db: MongoClient;

// ---- fake Brevo: records every email, can be switched to fail ----------------------------
const sent: { to: string; code: string; apiKey: string; subject: string }[] = [];
let brevoStatus = 201;
let brevo: Server;
let brevoUrl: string;

// ---- fake YouTube scraper (for usage counting) --------------------------------------------
let scraper: Server;
let scraperUrl: string;

// ---- fake Instagram scraper + file (for download usage) -------------------------------------
const FILE = Buffer.alloc(3000, 7);
let igServer: Server;
let igUrl: string;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: MONGO_VERSION } });
  mongoUri = mongo.getUri();
  db = await MongoClient.connect(mongoUri);

  brevo = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (brevoStatus === 201) {
        const j = JSON.parse(body);
        sent.push({
          to: j.to[0].email,
          code: /Your code: (\d{6})/.exec(j.textContent)![1]!,
          apiKey: String(req.headers["api-key"]),
          subject: j.subject,
        });
      }
      res.writeHead(brevoStatus, { "content-type": "application/json" }).end(brevoStatus === 201 ? '{"messageId":"x"}' : '{"code":"unauthorized"}');
    });
  });
  await new Promise<void>((r) => brevo.listen(0, "127.0.0.1", r));
  brevoUrl = `http://127.0.0.1:${(brevo.address() as AddressInfo).port}`;

  scraper = createServer((_req, res) => res.writeHead(200, { "content-type": "application/json" }).end('{"results":[]}'));
  await new Promise<void>((r) => scraper.listen(0, "127.0.0.1", r));
  scraperUrl = `http://127.0.0.1:${(scraper.address() as AddressInfo).port}`;

  igServer = createServer((req, res) => {
    if (req.url!.startsWith("/f.mp4")) return res.writeHead(200, { "content-type": "video/mp4", "content-length": String(FILE.length) }).end(FILE);
    res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({ id: "1", code: "P", link: "https://www.instagram.com/p/P/", images: [], videos: [{ link: `${igUrl}/f.mp4`, width: 720, height: 1280 }], carousel: [] }),
    );
  });
  await new Promise<void>((r) => igServer.listen(0, "127.0.0.1", r));
  igUrl = `http://127.0.0.1:${(igServer.address() as AddressInfo).port}`;
}, 300_000);

afterAll(async () => {
  await db?.close();
  await mongo?.stop();
  await new Promise<void>((r) => brevo.close(() => r()));
  await new Promise<void>((r) => scraper.close(() => r()));
  await new Promise<void>((r) => igServer.close(() => r()));
});

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
let dbName: string;
let n = 0;

async function makeApp(env: Record<string, string> = {}) {
  const config = loadConfig({
    API_KEYS: "admin:sk_admin_static",
    MONGODB_URI: mongoUri,
    MONGODB_DB: dbName,
    CORS_ORIGIN: "http://localhost:5173",
    BREVO_API_KEY: "brevo-test-key",
    BREVO_SENDER_EMAIL: "noreply@example.com",
    BREVO_API_URL: brevoUrl,
    YOUTUBE_URL: scraperUrl,
    INSTAGRAM_URL: igUrl,
    DOWNLOAD_ALLOWED_HOSTS_EXTRA: "127.0.0.1",
    RATE_LIMIT_MAX: "1000",
    NODE_ENV: "test",
    ...env,
  });
  const app = await buildApp(config, { cache: new MemoryCache(100), logger: false, usageFlushMs: 60_000 });
  await app.ready();
  return app;
}

const APP = "http://localhost:5173";
const post = (app: FastifyInstance, url: string, payload?: object, headers: Record<string, string> = {}) =>
  app.inject({ method: "POST", url, ...(payload ? { payload } : {}), headers });
const withKey = (key: string) => ({ "x-api-key": key });
const lastCode = (email: string) => [...sent].reverse().find((s) => s.to === email)!.code;

/** Lets the next code be sent at once (skips the 60s resend wait). */
const skipCooldown = (email: string) =>
  db.db(dbName).collection("email_codes").updateMany({ email }, { $set: { created_at: new Date(Date.now() - 120_000) } });

async function signIn(app: FastifyInstance, email: string) {
  expect((await post(app, "/v1/auth/request-code", { email })).statusCode).toBe(202);
  const res = await post(app, "/v1/auth/verify", { email, code: lastCode(email) });
  expect(res.statusCode).toBe(200);
  const body = res.json();
  return { body, auth: { authorization: `Bearer ${body.token}` } };
}

const keysOf = async (app: FastifyInstance, headers: Record<string, string>) =>
  (await app.inject({ url: "/v1/account/keys", headers })).json();

// the first test of a fresh database also creates its indexes: slow on a busy machine
describe("accounts: email sign-in and API keys", { timeout: 30_000 }, () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    dbName = `keys_test_${++n}`;
    sent.length = 0;
    brevoStatus = 201;
    app = await makeApp();
    return () => app.close();
  }, 30_000);

  it("sign up: email -> code -> session + first key, shown once", async () => {
    const res = await post(app, "/v1/auth/request-code", { email: "  Ada@Example.COM " });
    expect(res.json()).toEqual({ email: "ada@example.com", expires_in: 600, delivery: "email" });
    expect(sent[0]).toMatchObject({ to: "ada@example.com", apiKey: "brevo-test-key" });
    expect(sent[0]!.subject).toContain(sent[0]!.code);

    const v = await post(app, "/v1/auth/verify", { email: "ada@example.com", code: sent[0]!.code });
    const body = v.json();
    expect(body).toMatchObject({ email: "ada@example.com", plan: "free", new_account: true, api_key: { name: "Default" } });
    expect(body.api_key.key).toMatch(/^sk_live_[\w-]{43}$/);
    expect(body.token).toMatch(/^ss_/);
    expect(v.cookies).toEqual([]); // no cookies anywhere: works from any domain

    expect((await app.inject({ url: "/v1/catalog", headers: withKey(body.api_key.key) })).statusCode).toBe(200);
    const stored = await db.db(dbName).collection("api_keys").findOne({ email: "ada@example.com" });
    expect(JSON.stringify(stored)).not.toContain(body.api_key.key); // only the hash
  });

  it("signing in again gives no new key and lists keys without their values", async () => {
    const first = await signIn(app, "bo@example.com");
    await skipCooldown("bo@example.com");
    const again = await signIn(app, "bo@example.com");
    expect(again.body).toMatchObject({ new_account: false, api_key: null });
    const { keys, max } = await keysOf(app, again.auth);
    expect(max).toBe(5);
    expect(keys).toEqual([expect.objectContaining({ name: "Default", prefix: first.body.api_key.prefix })]);
    expect(JSON.stringify(keys)).not.toContain(first.body.api_key.key);
  });

  it("the session token works on the API itself, and ends on sign-out", async () => {
    const { auth, body } = await signIn(app, "cy@example.com");
    expect((await app.inject({ url: "/v1/catalog", headers: auth })).statusCode).toBe(200);
    expect((await app.inject({ url: "/v1/auth/session", headers: auth })).json().user).toEqual({ email: "cy@example.com", plan: "free" });
    expect((await app.inject("/v1/auth/session")).json()).toEqual({ user: null, sign_in: true });
    // never from a URL: URLs end up in logs
    expect((await app.inject(`/v1/catalog?api_key=${body.token}`)).statusCode).toBe(401);

    expect((await post(app, "/v1/auth/logout", undefined, auth)).statusCode).toBe(204);
    expect((await app.inject({ url: "/v1/catalog", headers: auth })).statusCode).toBe(401);
  });

  it("create, regenerate and revoke keys; usage stays with the account", async () => {
    const { auth, body } = await signIn(app, "di@example.com");
    const made = await post(app, "/v1/account/keys", { name: "  production  " }, auth);
    expect(made.statusCode).toBe(201);
    expect(made.headers["cache-control"]).toBe("no-store");
    const prod = made.json();
    expect(prod.name).toBe("production");
    await app.inject({ url: "/v1/run?platform=youtube&action=search&query=a", headers: withKey(prod.key) });

    const regen = (await post(app, `/v1/account/keys/${prod.id}/regenerate`, {}, auth)).json();
    expect(regen).toMatchObject({ name: "production" });
    expect(regen.key).not.toBe(prod.key);
    expect((await app.inject({ url: "/v1/catalog", headers: withKey(prod.key) })).statusCode).toBe(401);
    expect((await app.inject({ url: "/v1/catalog", headers: withKey(regen.key) })).statusCode).toBe(200);

    const del = await app.inject({ method: "DELETE", url: `/v1/account/keys/${regen.id}`, headers: auth });
    expect(del.statusCode).toBe(204);
    expect((await app.inject({ url: "/v1/catalog", headers: withKey(regen.key) })).statusCode).toBe(401);
    // the other key is untouched, and so is the sign-in
    expect((await app.inject({ url: "/v1/catalog", headers: withKey(body.api_key.key) })).statusCode).toBe(200);
    expect((await keysOf(app, auth)).keys.map((k: any) => k.name)).toEqual(["Default"]);

    const me = (await app.inject({ url: "/v1/me", headers: auth })).json();
    expect(me.usage.by_kind.run).toBe(1);
  });

  it("five keys at most, even when asked for at once; names are required", async () => {
    const { auth } = await signIn(app, "ed@example.com");
    const results = await Promise.all(Array.from({ length: 7 }, (_, i) => post(app, "/v1/account/keys", { name: "k" + i }, auth)));
    expect(results.filter((r) => r.statusCode === 201)).toHaveLength(4);
    expect((await keysOf(app, auth)).keys).toHaveLength(5);
    expect((await post(app, "/v1/account/keys", { name: " " }, auth)).json().error.message).toMatch(/name/);
  });

  it("nobody can touch another account's key", async () => {
    const a = await signIn(app, "fa@example.com");
    const b = await signIn(app, "gu@example.com");
    const { keys } = await keysOf(app, a.auth);
    for (const res of [
      await app.inject({ method: "DELETE", url: `/v1/account/keys/${keys[0].id}`, headers: b.auth }),
      await post(app, `/v1/account/keys/${keys[0].id}/regenerate`, {}, b.auth),
      await app.inject({ method: "DELETE", url: "/v1/account/keys/not-an-id", headers: b.auth }),
    ]) {
      expect(res.statusCode).toBe(404);
    }
    expect((await app.inject({ url: "/v1/catalog", headers: withKey(a.body.api_key.key) })).statusCode).toBe(200);
  });

  it("an API key cannot manage keys", async () => {
    const { body } = await signIn(app, "hu@example.com");
    const res = await app.inject({ method: "POST", url: "/v1/account/keys", payload: { name: "x" }, headers: withKey(body.api_key.key) });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.message).toMatch(/Sign in/);
  });

  it("the web app may call from its own domain (CORS with the Authorization header)", async () => {
    const preflight = await app.inject({
      method: "OPTIONS",
      url: "/v1/account/keys",
      headers: { origin: APP, "access-control-request-method": "POST", "access-control-request-headers": "authorization,content-type" },
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe(APP);
    expect(String(preflight.headers["access-control-allow-headers"])).toContain("authorization");
  });

  it("jobs made while signed in are visible to the account's keys", async () => {
    const { auth, body } = await signIn(app, "jo@example.com");
    const job = await post(app, "/v1/jobs", { type: "search", platform: "youtube", q: "x", limit: 1 }, auth);
    expect(job.statusCode).toBe(202);
    const listed = (await app.inject({ url: "/v1/jobs", headers: withKey(body.api_key.key) })).json().jobs;
    expect(listed.map((j: any) => j.id)).toEqual([job.json().id]);
  });

  it("downloads count per email, with their bytes (also through signed links)", async () => {
    const { body, auth } = await signIn(app, "dl@example.com");
    const m = (await app.inject({ url: `/v1/media?url=${encodeURIComponent("https://www.instagram.com/p/P/")}`, headers: withKey(body.api_key.key) })).json();
    const file = await app.inject({ url: m.items[0].download_url }); // no key: the link carries the email
    expect(file.rawPayload.length).toBe(FILE.length);
    await new Promise((r) => setTimeout(r, 50)); // usage is recorded when the stream closes
    const me = (await app.inject({ url: "/v1/me", headers: auth })).json();
    expect(me.usage.downloads.today).toEqual({ files: 1, bytes: FILE.length });
    expect(me.usage.by_kind).toMatchObject({ media: 1, download: 1 });
  });

  it("wrong codes: tries left, then locked; expired codes don't work", async () => {
    await post(app, "/v1/auth/request-code", { email: "ka@example.com" });
    const good = lastCode("ka@example.com");
    const wrong = good === "000000" ? "111111" : "000000";
    const messages = [];
    for (let i = 0; i < 5; i++) messages.push((await post(app, "/v1/auth/verify", { email: "ka@example.com", code: wrong })).json().error.message);
    expect(messages[0]).toMatch(/4 tries left/);
    expect(messages[4]).toMatch(/last try/);
    expect((await post(app, "/v1/auth/verify", { email: "ka@example.com", code: good })).json().error.message).toMatch(/No valid code/);

    await skipCooldown("ka@example.com");
    await post(app, "/v1/auth/request-code", { email: "ka@example.com" });
    await db.db(dbName).collection("email_codes").updateMany({}, { $set: { expires_at: new Date(Date.now() - 1000) } });
    const late = await post(app, "/v1/auth/verify", { email: "ka@example.com", code: lastCode("ka@example.com") });
    expect(late.json().error.message).toMatch(/No valid code/);
  });

  it("limits sending: one per minute, five per hour", async () => {
    await post(app, "/v1/auth/request-code", { email: "li@example.com" });
    const again = await post(app, "/v1/auth/request-code", { email: "li@example.com" });
    expect(again.statusCode).toBe(429);
    expect(again.json().error.message).toMatch(/Wait \d+s/);
    for (let i = 0; i < 4; i++) {
      await skipCooldown("li@example.com");
      expect((await post(app, "/v1/auth/request-code", { email: "li@example.com" })).statusCode).toBe(202);
    }
    await skipCooldown("li@example.com");
    expect((await post(app, "/v1/auth/request-code", { email: "li@example.com" })).json().error.message).toMatch(/last hour/);
  });

  it("validates input, and an email that can't be sent is not counted", async () => {
    expect((await post(app, "/v1/auth/request-code", { email: "not-an-email" })).json().error.message).toMatch(/valid email/);
    expect((await post(app, "/v1/auth/verify", { email: "a@b.co", code: "12" })).json().error.message).toMatch(/6 digits/);
    brevoStatus = 401;
    const res = await post(app, "/v1/auth/request-code", { email: "mo@example.com" });
    expect(res.statusCode).toBe(503);
    brevoStatus = 201;
    expect((await post(app, "/v1/auth/request-code", { email: "mo@example.com" })).statusCode).toBe(202);
  });

  it("static API_KEYS keep working next to accounts", async () => {
    const me = (await app.inject({ url: "/v1/me", headers: withKey("sk_admin_static") })).json();
    expect(me).toMatchObject({ email: null, key_name: "admin", plan: "static" });
    expect((await app.inject({ url: "/v1/catalog", headers: withKey("sk_live_nope") })).statusCode).toBe(401);
    expect((await app.inject("/health")).json().accounts).toBe("mongodb");
  });

  it("migrates a one-key-per-email database: the old key keeps working", async () => {
    const old = `sk_live_${"a".repeat(43)}`;
    dbName = `keys_test_${++n}`;
    const col = db.db(dbName).collection("api_keys");
    await col.createIndex({ email: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_active_key_per_email" });
    await col.insertOne({ email: "old@example.com", key_hash: sha256(old), key_enc: "x.y.z", key_prefix: old.slice(0, 12), active: true, created_at: new Date() });
    await db.db(dbName).collection("accounts").insertOne({ email: "old@example.com", plan: "free", created_at: new Date() });

    const migrated = await makeApp();
    expect((await migrated.inject({ url: "/v1/catalog", headers: withKey(old) })).statusCode).toBe(200);
    const doc = await col.findOne({ email: "old@example.com" });
    expect(doc).toMatchObject({ name: "Default" });
    expect(doc!.key_enc).toBeUndefined();
    expect((await col.indexes()).map((i) => i.name)).not.toContain("one_active_key_per_email");
    const { auth } = await signIn(migrated, "old@example.com");
    expect((await post(migrated, "/v1/account/keys", { name: "second" }, auth)).statusCode).toBe(201);
    await migrated.close();
  });
});

describe("without accounts", () => {
  it("no MONGODB_URI: sign-in answers 503, static keys unchanged", async () => {
    const app = await buildApp(loadConfig({ API_KEYS: "sk_x", NODE_ENV: "test" }), { logger: false });
    const res = await app.inject({ method: "POST", url: "/v1/auth/request-code", payload: { email: "a@b.co" } });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.message).toMatch(/MONGODB_URI/);
    expect((await app.inject("/v1/auth/session")).json()).toEqual({ user: null, sign_in: false });
    expect((await app.inject({ url: "/v1/catalog", headers: withKey("sk_x") })).statusCode).toBe(200);
    expect((await app.inject("/health")).json().accounts).toBe("off");
    await app.close();
  });

  it("no Brevo key in development: the code goes to the log", async () => {
    dbName = `keys_test_${++n}`;
    const app = await makeApp({ BREVO_API_KEY: "" });
    const res = await app.inject({ method: "POST", url: "/v1/auth/request-code", payload: { email: "dev@example.com" } });
    expect(res.json()).toMatchObject({ delivery: "server-log" });
    await app.close();
  });

  it("an unreachable database is a 503, and static keys still work", async () => {
    const app = await buildApp(
      loadConfig({ API_KEYS: "sk_x", MONGODB_URI: "mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=300", NODE_ENV: "test" }),
      { logger: false },
    );
    expect((await app.inject({ method: "POST", url: "/v1/auth/request-code", payload: { email: "a@b.co" } })).statusCode).toBe(503);
    expect((await app.inject({ url: "/v1/catalog", headers: withKey("sk_x") })).statusCode).toBe(200);
    expect((await app.inject({ url: "/v1/catalog", headers: withKey("sk_live_whatever") })).statusCode).toBe(503);
    await app.close();
  }, 30_000);
});
