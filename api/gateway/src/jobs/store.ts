import type { Redis } from "ioredis";
import type { Job } from "./types.js";

/**
 * Where jobs, their results and the queue live.
 *
 * MemoryJobStore: one process, lost on restart (fine for local use).
 * RedisJobStore:  survives restarts, shared by several gateway processes;
 *                 a job interrupted mid-way resumes from its saved cursor.
 */
export interface JobStore {
  readonly kind: "memory" | "redis";
  /** Stores a new job (not queued yet). */
  create(job: Job): Promise<void>;
  get(id: string): Promise<Job | undefined>;
  save(job: Job): Promise<void>;
  /** Newest first. */
  list(owner: string, max: number): Promise<Job[]>;
  remove(id: string): Promise<void>;

  enqueue(id: string): Promise<void>;
  /** Takes the next queued id; each id goes to exactly one caller. */
  claim(): Promise<string | undefined>;
  setRunning(id: string, running: boolean): Promise<void>;
  runningIds(): Promise<string[]>;

  requestCancel(id: string): Promise<void>;
  isCancelRequested(id: string): Promise<boolean>;

  /** Returns the new number of results. */
  appendResults(id: string, items: unknown[]): Promise<number>;
  results(id: string, offset: number, count: number): Promise<unknown[]>;
  resultCount(id: string): Promise<number>;
  close(): Promise<void>;
}

const expired = (job: Job) => Date.parse(job.expires_at) <= Date.now();

export class MemoryJobStore implements JobStore {
  readonly kind = "memory" as const;
  private jobs = new Map<string, Job>();
  private resultsById = new Map<string, unknown[]>();
  private queue: string[] = [];
  private running = new Set<string>();
  private cancels = new Set<string>();

  async create(job: Job) {
    this.sweep();
    this.jobs.set(job.id, structuredClone(job));
    this.resultsById.set(job.id, []);
  }
  async get(id: string) {
    const job = this.jobs.get(id);
    if (job && expired(job)) {
      await this.remove(id);
      return undefined;
    }
    return job ? structuredClone(job) : undefined;
  }
  async save(job: Job) {
    if (this.jobs.has(job.id)) this.jobs.set(job.id, structuredClone(job));
  }
  async list(owner: string, max: number) {
    this.sweep();
    return [...this.jobs.values()]
      .filter((j) => j.owner === owner)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, max)
      .map((j) => structuredClone(j));
  }
  async remove(id: string) {
    this.jobs.delete(id);
    this.resultsById.delete(id);
    this.running.delete(id);
    this.cancels.delete(id);
    this.queue = this.queue.filter((q) => q !== id);
  }
  async enqueue(id: string) {
    this.queue.push(id);
  }
  async claim() {
    return this.queue.shift();
  }
  async setRunning(id: string, running: boolean) {
    if (running) this.running.add(id);
    else this.running.delete(id);
  }
  async runningIds() {
    return [...this.running];
  }
  async requestCancel(id: string) {
    this.cancels.add(id);
  }
  async isCancelRequested(id: string) {
    return this.cancels.has(id);
  }
  async appendResults(id: string, items: unknown[]) {
    const list = this.resultsById.get(id);
    if (!list) return 0;
    list.push(...items);
    return list.length;
  }
  async results(id: string, offset: number, count: number) {
    return (this.resultsById.get(id) ?? []).slice(offset, offset + count);
  }
  async resultCount(id: string) {
    return this.resultsById.get(id)?.length ?? 0;
  }
  async close() {}

  private sweep() {
    for (const [id, job] of this.jobs) if (expired(job) && !this.running.has(id)) void this.remove(id);
  }
}

/**
 * Keys (prefix "jobs:"):
 *   jobs:job:{id}          JSON of the Job              (expires with the job)
 *   jobs:results:{id}      list of JSON results         (expires with the job)
 *   jobs:owner:{owner}     sorted set of ids by creation time
 *   jobs:queue             list of queued ids
 *   jobs:running           set of ids being worked on (crash recovery)
 *   jobs:cancel            set of ids asked to stop
 */
export class RedisJobStore implements JobStore {
  readonly kind = "redis" as const;
  constructor(private readonly redis: Redis, private readonly prefix = "jobs:") {}

  private k = {
    job: (id: string) => `${this.prefix}job:${id}`,
    results: (id: string) => `${this.prefix}results:${id}`,
    owner: (owner: string) => `${this.prefix}owner:${owner}`,
    queue: () => `${this.prefix}queue`,
    running: () => `${this.prefix}running`,
    cancel: () => `${this.prefix}cancel`,
  };

  private ttl(job: Job) {
    return Math.max(60, Math.ceil((Date.parse(job.expires_at) - Date.now()) / 1000));
  }

  async create(job: Job) {
    await this.redis
      .multi()
      .set(this.k.job(job.id), JSON.stringify(job), "EX", this.ttl(job))
      .zadd(this.k.owner(job.owner), Date.parse(job.created_at), job.id)
      .exec();
  }
  async get(id: string) {
    const raw = await this.redis.get(this.k.job(id));
    return raw ? (JSON.parse(raw) as Job) : undefined;
  }
  async save(job: Job) {
    const ttl = this.ttl(job);
    await this.redis
      .multi()
      .set(this.k.job(job.id), JSON.stringify(job), "EX", ttl)
      .expire(this.k.results(job.id), ttl)
      .exec();
  }
  async list(owner: string, max: number) {
    const ids = await this.redis.zrevrange(this.k.owner(owner), 0, max * 2);
    const jobs: Job[] = [];
    const gone: string[] = [];
    for (const id of ids) {
      const job = await this.get(id);
      if (job) jobs.push(job);
      else gone.push(id);
    }
    if (gone.length) await this.redis.zrem(this.k.owner(owner), ...gone);
    return jobs.slice(0, max);
  }
  async remove(id: string) {
    const job = await this.get(id);
    const m = this.redis
      .multi()
      .del(this.k.job(id), this.k.results(id))
      .lrem(this.k.queue(), 0, id)
      .srem(this.k.running(), id)
      .srem(this.k.cancel(), id);
    if (job) m.zrem(this.k.owner(job.owner), id);
    await m.exec();
  }
  async enqueue(id: string) {
    await this.redis.rpush(this.k.queue(), id);
  }
  async claim() {
    return (await this.redis.lpop(this.k.queue())) ?? undefined;
  }
  async setRunning(id: string, running: boolean) {
    if (running) await this.redis.sadd(this.k.running(), id);
    else await this.redis.srem(this.k.running(), id);
  }
  async runningIds() {
    return this.redis.smembers(this.k.running());
  }
  async requestCancel(id: string) {
    await this.redis.sadd(this.k.cancel(), id);
  }
  async isCancelRequested(id: string) {
    return (await this.redis.sismember(this.k.cancel(), id)) === 1;
  }
  async appendResults(id: string, items: unknown[]) {
    if (!items.length) return this.resultCount(id);
    return this.redis.rpush(this.k.results(id), ...items.map((i) => JSON.stringify(i)));
  }
  async results(id: string, offset: number, count: number) {
    if (count <= 0) return [];
    const raw = await this.redis.lrange(this.k.results(id), offset, offset + count - 1);
    return raw.map((r) => JSON.parse(r) as unknown);
  }
  async resultCount(id: string) {
    return this.redis.llen(this.k.results(id));
  }
  async close() {}
}
