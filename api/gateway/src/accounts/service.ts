import type { FastifyBaseLogger } from "fastify";
import { type Collection, type Db, MongoClient, ObjectId } from "mongodb";
import type { AccountsConfig } from "../config.js";
import { ApiError } from "../errors.js";
import { codeHash, keyPrefix, newApiKey, newCode, newSessionToken, sameHash, sha256 } from "./crypto.js";
import type { Mailer } from "./email.js";
import type { PlanId } from "./plans.js";
import { type UsageDoc, UsageRecorder } from "./usage.js";

// ---- documents --------------------------------------------------------------------------

interface AccountDoc {
  email: string;
  plan: PlanId;
  created_at: Date;
  verified_at: Date;
}

interface KeyDoc {
  email: string;
  name: string;
  /** Only the hash is stored: a full key is shown once, when it is created. */
  key_hash: string;
  key_prefix: string;
  active: boolean;
  created_at: Date;
  last_used_at: Date | null;
  revoked_at: Date | null;
}

interface CodeDoc {
  email: string;
  code_hash: string;
  attempts: number;
  used: boolean;
  created_at: Date;
  expires_at: Date;
  /** Kept an hour (for the per-hour send limit), then removed by a TTL index. */
  purge_at: Date;
}

interface SessionDoc {
  token_hash: string;
  email: string;
  created_at: Date;
  expires_at: Date;
}

/** Who a request belongs to: signed in (session) or calling with an API key. */
export interface Caller {
  email: string;
  plan: PlanId;
  via: "key" | "session";
  /** Set when calling with a key. */
  keyPrefix?: string;
}

export interface KeyInfo {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
}

/** A new key: the only time the full value is returned. */
export interface NewKey extends KeyInfo {
  key: string;
}

export interface SignInResult {
  email: string;
  plan: PlanId;
  new_account: boolean;
  /** The first key, for a new account only. */
  api_key: NewKey | null;
  session: { token: string; expires_at: Date };
}

// ---- limits -------------------------------------------------------------------------------

const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_S = 60;
const CODES_PER_HOUR = 5;
export const SESSION_TTL_S = 30 * 24 * 3600;
export const MAX_KEYS = 5;
const SESSION_CACHE_MS = 30_000;
const CACHE_TTL_MS = 60_000;
const MISS_TTL_MS = 10_000;
const TOUCH_EVERY_MS = 5 * 60_000;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: unknown): string {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL.test(email)) throw new ApiError("bad_request", "Enter a valid email address");
  return email;
}

/**
 * Accounts in MongoDB. Signing in is an email code (no passwords) and gives a
 * session; API keys are separate, up to MAX_KEYS named ones per account.
 * Usage, limits and jobs follow the email.
 */
export class AccountsService {
  readonly usage: UsageRecorder;
  private readonly client: MongoClient;
  private readonly db: Db;
  private readonly cache = new Map<string, { value: Caller | null; expires: number }>();
  /** One key change per account at a time, so the key limit can't be raced past. */
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly touched = new Map<string, number>();
  private ready: Promise<void> | undefined;

  private readonly accounts: Collection<AccountDoc>;
  private readonly keys: Collection<KeyDoc>;
  private readonly codes: Collection<CodeDoc>;
  private readonly sessions: Collection<SessionDoc>;

  constructor(
    private readonly cfg: AccountsConfig,
    private readonly mailer: Mailer,
    private readonly log: FastifyBaseLogger,
    opts: { usageFlushMs?: number } = {},
  ) {
    // 15s rides out a slow or flaky network (a value in the connection string wins)
    const patience = /serverSelectionTimeoutMS=/i.test(cfg.mongoUri!) ? {} : { serverSelectionTimeoutMS: 15_000 };
    this.client = new MongoClient(cfg.mongoUri!, { ...patience, appName: "social-scraper-gateway" });
    this.db = this.client.db(cfg.mongoDb);
    this.accounts = this.db.collection("accounts");
    this.keys = this.db.collection("api_keys");
    this.codes = this.db.collection("email_codes");
    this.sessions = this.db.collection("sessions");
    this.usage = new UsageRecorder(this.db.collection<UsageDoc>("usage_daily"), opts.usageFlushMs);
  }

  get mailerKind() {
    return this.mailer.kind;
  }

  /** Connects and creates indexes. Failure is logged, not fatal: static keys keep working. */
  start(): Promise<void> {
    this.ready ??= (async () => {
      await this.client.connect();
      await this.migrate();
      await Promise.all([
        this.accounts.createIndex({ email: 1 }, { unique: true }),
        this.keys.createIndex({ key_hash: 1 }, { unique: true }),
        this.keys.createIndex({ email: 1, active: 1 }),
        this.codes.createIndex({ email: 1, created_at: -1 }),
        this.codes.createIndex({ purge_at: 1 }, { expireAfterSeconds: 0 }),
        this.sessions.createIndex({ token_hash: 1 }, { unique: true }),
        this.sessions.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),
        this.db.collection("usage_daily").createIndex({ email: 1, day: 1 }, { unique: true }),
      ]);
      this.usage.start();
    })().catch((err) => {
      this.ready = undefined; // try again on the next call
      this.log.error({ err: err.message }, "MongoDB unavailable: self-serve keys are off until it answers");
      throw err;
    });
    return this.ready;
  }

  /** Data from the one-key-per-email version: allow several keys, name them, drop stored ciphertext. */
  private async migrate() {
    await this.keys.dropIndex("one_active_key_per_email").catch(() => {}); // not there: nothing to do
    await this.db.collection("api_keys").updateMany({ name: { $exists: false } }, { $set: { name: "Default" }, $unset: { key_enc: "" } });
  }

  async stop() {
    await this.usage.stop();
    await this.client.close();
  }

  async health(): Promise<"mongodb" | "down"> {
    try {
      await this.guard(() => this.db.command({ ping: 1 }, { timeoutMS: 2000 }));
      return "mongodb";
    } catch {
      return "down";
    }
  }

  // ---- 1. send a code -----------------------------------------------------------------------

  async requestCode(rawEmail: unknown) {
    const email = normalizeEmail(rawEmail);
    return this.guard(async () => {
      const now = Date.now();
      const last = await this.codes.findOne({ email }, { sort: { created_at: -1 } });
      if (last) {
        const wait = RESEND_COOLDOWN_S - Math.floor((now - last.created_at.getTime()) / 1000);
        if (wait > 0) throw new ApiError("rate_limited", `A code was just sent. Wait ${wait}s before asking for another.`, undefined, { retry_after: wait });
      }
      const recent = await this.codes.countDocuments({ email, created_at: { $gt: new Date(now - 3600_000) } });
      if (recent >= CODES_PER_HOUR) {
        throw new ApiError("rate_limited", "Too many codes for this email in the last hour. Try again later.");
      }

      const code = newCode();
      const doc: CodeDoc = {
        email,
        code_hash: codeHash(email, code),
        attempts: 0,
        used: false,
        created_at: new Date(now),
        expires_at: new Date(now + this.cfg.codeTtlMin * 60_000),
        purge_at: new Date(now + 3600_000),
      };
      const { insertedId } = await this.codes.insertOne(doc);
      try {
        await this.mailer.sendCode(email, code, this.cfg.codeTtlMin);
      } catch (err) {
        await this.codes.deleteOne({ _id: insertedId }); // unsent codes don't count against the limits
        throw err;
      }
      return { email, expires_in: this.cfg.codeTtlMin * 60, delivery: this.mailer.kind === "log" ? "server-log" : "email" };
    });
  }

  // ---- 2. check the code: sign in --------------------------------------------------------------

  async signIn(rawEmail: unknown, rawCode: unknown): Promise<SignInResult> {
    const email = normalizeEmail(rawEmail);
    const code = typeof rawCode === "string" || typeof rawCode === "number" ? String(rawCode).replace(/\s/g, "") : "";
    if (!/^\d{6}$/.test(code)) throw new ApiError("bad_request", "The code is the 6 digits from the email");

    return this.guard(async () => {
      const now = new Date();
      const doc = await this.codes.findOne(
        { email, used: false, expires_at: { $gt: now }, attempts: { $lt: MAX_ATTEMPTS } },
        { sort: { created_at: -1 } },
      );
      if (!doc) throw new ApiError("bad_request", "No valid code for this email (expired or used up). Ask for a new one.");
      if (!sameHash(doc.code_hash, codeHash(email, code))) {
        await this.codes.updateOne({ _id: doc._id }, { $inc: { attempts: 1 } });
        const left = MAX_ATTEMPTS - doc.attempts - 1;
        throw new ApiError(
          "bad_request",
          left > 0 ? `Wrong code. ${left} ${left === 1 ? "try" : "tries"} left.` : "Wrong code. That was the last try: ask for a new code.",
        );
      }
      await this.codes.updateMany({ email, used: false }, { $set: { used: true } });

      const upsert = await this.accounts.updateOne(
        { email },
        { $setOnInsert: { email, plan: "free" as PlanId, created_at: now }, $set: { verified_at: now } },
        { upsert: true },
      );
      const newAccount = upsert.upsertedCount > 0;
      const account = (await this.accounts.findOne({ email }))!;
      const apiKey = newAccount ? await this.insertKey(email, "Default") : null;

      const token = newSessionToken();
      const expires = new Date(Date.now() + SESSION_TTL_S * 1000);
      await this.sessions.insertOne({ token_hash: sha256(token), email, created_at: now, expires_at: expires });
      return { email, plan: account.plan, new_account: newAccount, api_key: apiKey, session: { token, expires_at: expires } };
    });
  }

  // ---- sessions ------------------------------------------------------------------------------------

  async session(token: string): Promise<Caller | null> {
    if (!token.startsWith("ss_")) return null;
    return this.cached(sha256(token), SESSION_CACHE_MS, async (hash) => {
      const doc = await this.sessions.findOne({ token_hash: hash, expires_at: { $gt: new Date() } });
      if (!doc) return null;
      const account = await this.accounts.findOne({ email: doc.email });
      return { email: doc.email, plan: account?.plan ?? "free", via: "session" };
    });
  }

  async signOut(token: string) {
    const hash = sha256(token);
    await this.guard(() => this.sessions.deleteOne({ token_hash: hash }));
    this.cache.delete(hash);
  }

  // ---- API keys ------------------------------------------------------------------------------------

  async listKeys(email: string): Promise<KeyInfo[]> {
    return this.guard(async () => {
      const docs = await this.keys.find({ email, active: true }).sort({ created_at: 1 }).toArray();
      return docs.map((d) => info(d._id, d));
    });
  }

  async createKey(email: string, rawName: unknown): Promise<NewKey> {
    const name = keyName(rawName);
    return this.guard(() =>
      this.locked(email, async () => {
        if ((await this.keys.countDocuments({ email, active: true })) >= MAX_KEYS) {
          throw new ApiError("bad_request", `You have ${MAX_KEYS} keys, the most allowed. Revoke one to create another.`);
        }
        return this.insertKey(email, name);
      }),
    );
  }

  /** A new value under the same name; the old one stops working at once. */
  async regenerateKey(email: string, id: string): Promise<NewKey> {
    return this.guard(() =>
      this.locked(email, async () => {
        const old = await this.deactivate(email, id);
        return this.insertKey(email, old.name);
      }),
    );
  }

  async revokeKey(email: string, id: string): Promise<void> {
    await this.guard(() => this.locked(email, () => this.deactivate(email, id)));
  }

  // ---- auth ----------------------------------------------------------------------------------------

  /** The account behind a key, or null. Cached for a minute (misses for 10s). */
  async resolve(key: string): Promise<Caller | null> {
    if (!key.startsWith("sk_live_")) return null;
    return this.cached(sha256(key), CACHE_TTL_MS, async (hash) => {
      const doc = await this.keys.findOne({ key_hash: hash, active: true });
      if (!doc) return null;
      const account = await this.accounts.findOne({ email: doc.email });
      this.touch(hash);
      return { email: doc.email, plan: account?.plan ?? "free", via: "key", keyPrefix: doc.key_prefix };
    });
  }

  async me(caller: Caller) {
    return this.guard(async () => {
      const [account, usage] = await Promise.all([
        this.accounts.findOne({ email: caller.email }),
        this.usage.summary(caller.email, 30),
      ]);
      return {
        email: caller.email,
        plan: account?.plan ?? "free",
        member_since: account?.created_at?.toISOString() ?? null,
        ...(caller.keyPrefix ? { key_prefix: caller.keyPrefix } : {}),
        usage,
      };
    });
  }

  // ---- internals ---------------------------------------------------------------------------------

  private async insertKey(email: string, name: string): Promise<NewKey> {
    const key = newApiKey();
    const doc: KeyDoc = {
      email,
      name,
      key_hash: sha256(key),
      key_prefix: keyPrefix(key),
      active: true,
      created_at: new Date(),
      last_used_at: null,
      revoked_at: null,
    };
    const { insertedId } = await this.keys.insertOne({ ...doc });
    return { ...info(insertedId, doc), key };
  }

  /** Revokes one of this account's keys. Someone else's id is "not found". */
  private async deactivate(email: string, id: string): Promise<KeyDoc> {
    const old = ObjectId.isValid(id)
      ? await this.keys.findOneAndUpdate({ _id: new ObjectId(id), email, active: true }, { $set: { active: false, revoked_at: new Date() } })
      : null;
    if (!old) throw new ApiError("not_found", "No such API key");
    this.cache.delete(old.key_hash);
    return old;
  }

  private async cached(hash: string, ttlMs: number, load: (hash: string) => Promise<Caller | null>): Promise<Caller | null> {
    const hit = this.cache.get(hash);
    if (hit && hit.expires > Date.now()) return hit.value;
    const value = await this.guard(() => load(hash));
    if (this.cache.size > 10_000) this.cache.clear();
    this.cache.set(hash, { value, expires: Date.now() + (value ? ttlMs : MISS_TTL_MS) });
    return value;
  }

  private async locked<T>(email: string, fn: () => Promise<T>): Promise<T> {
    const before = this.locks.get(email) ?? Promise.resolve();
    const run = before.catch(() => {}).then(fn);
    this.locks.set(email, run);
    try {
      return await run;
    } finally {
      if (this.locks.get(email) === run) this.locks.delete(email);
    }
  }

  /** last_used_at, written at most every 5 minutes per key. */
  private touch(hash: string) {
    const last = this.touched.get(hash) ?? 0;
    if (Date.now() - last < TOUCH_EVERY_MS) return;
    this.touched.set(hash, Date.now());
    void this.keys.updateOne({ key_hash: hash }, { $set: { last_used_at: new Date() } }).catch(() => {});
  }

  /** Database trouble becomes a 503 the caller can understand; our own ApiErrors pass through. */
  private async guard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      await this.start();
    } catch {
      throw new ApiError("service_unavailable", "The key service is unavailable (database unreachable). Try again shortly.");
    }
    try {
      return await fn();
    } catch (err) {
      if (err instanceof ApiError) throw err;
      this.log.error({ err }, "accounts database error");
      throw new ApiError("service_unavailable", "The key service had a database problem. Try again shortly.");
    }
  }
}

const info = (id: ObjectId, d: KeyDoc): KeyInfo => ({
  id: id.toHexString(),
  name: d.name,
  prefix: d.key_prefix,
  created_at: d.created_at.toISOString(),
  last_used_at: d.last_used_at?.toISOString() ?? null,
});

function keyName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!name || name.length > 40) throw new ApiError("bad_request", "Give the key a name (1 to 40 characters)");
  return name;
}
