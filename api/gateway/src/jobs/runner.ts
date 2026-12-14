import type { FastifyBaseLogger } from "fastify";
import type { JobsConfig, WebhooksConfig } from "../config.js";
import { ApiError, type ErrorCode } from "../errors.js";
import type { ScrapeService } from "../scrape.js";
import { detect } from "../unified/detect.js";
import { CALLS, normalize, type Operation } from "../unified/operations.js";
import type { Page, PlatformId } from "../unified/types.js";
import type { JobStore } from "./store.js";
import type { BulkResult, Job, JobType } from "./types.js";
import { deliver } from "./webhook.js";

export const OPERATION: Record<JobType, Operation> = {
  comments: "comments",
  user_posts: "userPosts",
  search: "search",
  profiles: "profile",
  posts: "post",
};

/** Errors worth another try: the platform or scraper may answer next time. */
const TRANSIENT: ErrorCode[] = ["upstream_error", "platform_blocked", "upstream_timeout", "scraper_unavailable", "rate_limited"];

/** A worker that has not touched a running job for this long is presumed dead. */
const STALE_MS = 5 * 60_000;

type Outcome = "done" | "stopped" | "cancelled";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();

/**
 * Pulls job ids off the store's queue and works through them, at most
 * `concurrency` at a time. Progress is saved after every page / input, so a
 * job stopped by a shutdown (or a crash, with Redis) continues where it left off.
 */
export class JobRunner {
  private timer: NodeJS.Timeout | undefined;
  private recoverTimer: NodeJS.Timeout | undefined;
  private active = new Map<string, Promise<void>>();
  private webhooks = new Set<Promise<void>>();
  private stopping = false;
  private ticking = false;

  constructor(
    private readonly store: JobStore,
    private readonly scrape: ScrapeService,
    private readonly cfg: JobsConfig,
    private readonly hooks: WebhooksConfig,
    private readonly log: FastifyBaseLogger,
  ) {}

  start() {
    this.stopping = false;
    void this.recover().finally(() => this.kick());
    this.timer = setInterval(() => this.kick(), this.cfg.pollMs);
    this.recoverTimer = setInterval(() => void this.recover(), 60_000);
    this.timer.unref();
    this.recoverTimer.unref();
  }

  /** Lets running jobs finish their current page, then puts them back in the queue. */
  async stop() {
    this.stopping = true;
    clearInterval(this.timer);
    clearInterval(this.recoverTimer);
    await Promise.allSettled([...this.active.values()]);
    await Promise.allSettled([...this.webhooks]);
  }

  /** Resolves when nothing is running and the queue is empty (tests). */
  async idle() {
    for (;;) {
      await this.tick();
      if (this.active.size === 0 && this.webhooks.size === 0) return;
      await Promise.allSettled([...this.active.values(), ...this.webhooks]);
    }
  }

  get running() {
    return this.active.size;
  }

  /** Called when a job is created, so it starts without waiting for the next poll. */
  kick() {
    void this.tick();
  }

  private async tick() {
    if (this.ticking || this.stopping) return;
    this.ticking = true;
    try {
      while (!this.stopping && this.active.size < this.cfg.concurrency) {
        const id = await this.store.claim();
        if (!id) break;
        if (this.active.has(id)) continue;
        const run = this.run(id)
          .catch((err) => this.log.error({ err, job: id }, "job runner crashed"))
          .finally(() => {
            this.active.delete(id);
            this.kick();
          });
        this.active.set(id, run);
      }
    } catch (err) {
      this.log.warn({ err }, "job queue unavailable");
    } finally {
      this.ticking = false;
    }
  }

  /** Requeues jobs whose worker vanished (process crash / kill) so they resume. */
  private async recover() {
    try {
      for (const id of await this.store.runningIds()) {
        if (this.active.has(id)) continue;
        const job = await this.store.get(id);
        if (!job) {
          await this.store.setRunning(id, false);
          continue;
        }
        const last = Date.parse(job.heartbeat_at ?? job.started_at ?? job.created_at);
        if (job.status === "running" && Date.now() - last > STALE_MS) {
          this.log.warn({ job: id }, "resuming a job whose worker stopped");
          job.status = "queued";
          await this.store.save(job);
          await this.store.setRunning(id, false);
          await this.store.enqueue(id);
        } else if (job.status !== "running") {
          await this.store.setRunning(id, false);
        }
      }
    } catch (err) {
      this.log.warn({ err }, "job recovery failed");
    }
  }

  private async run(id: string) {
    const job = await this.store.get(id);
    if (!job || job.status !== "queued") return;

    if (await this.store.isCancelRequested(id)) {
      await this.finish(job, "cancelled");
      return;
    }

    job.status = "running";
    job.started_at ??= now();
    job.heartbeat_at = now();
    await this.store.setRunning(id, true);
    await this.store.save(job);

    let outcome: Outcome;
    try {
      outcome = job.inputs ? await this.runBulk(job) : await this.runPaged(job);
    } catch (err) {
      await this.store.setRunning(id, false);
      // Shutting down mid-retry: not the job's fault, resume it after the restart.
      if (this.stopping && err instanceof ApiError && TRANSIENT.includes(err.code)) {
        outcome = "stopped";
      } else {
        const e = err instanceof ApiError ? err : new ApiError("internal_error", "Unexpected failure while running the job");
        if (!(err instanceof ApiError)) this.log.error({ err, job: id }, "job failed unexpectedly");
        job.error = { code: e.code, message: e.message };
        await this.finish(job, "failed");
        return;
      }
    }
    await this.store.setRunning(id, false);

    if (outcome === "stopped") {
      job.status = "queued";
      await this.store.save(job);
      await this.store.enqueue(id);
      return;
    }
    await this.finish(job, outcome === "cancelled" ? "cancelled" : "completed");
  }

  private async finish(job: Job, status: "completed" | "failed" | "cancelled") {
    job.status = status;
    job.finished_at = now();
    job.heartbeat_at = now();
    await this.store.save(job);
    if (job.webhook && status !== "cancelled") this.sendWebhook(job);
  }

  private sendWebhook(job: Job) {
    const hook = job.webhook!;
    const p = (async () => {
      const result = await deliver(hook.url, { event: `job.${job.status}`, job: publicJob(job) }, job.id, this.hooks);
      const fresh = (await this.store.get(job.id)) ?? job;
      fresh.webhook = { url: hook.url, status: result.ok ? "delivered" : "failed", attempts: result.attempts, last_error: result.error };
      await this.store.save(fresh);
      if (!result.ok) this.log.warn({ job: job.id, error: result.error }, "webhook delivery failed");
    })()
      .catch((err) => this.log.error({ err, job: job.id }, "webhook bookkeeping failed"))
      .finally(() => this.webhooks.delete(p));
    this.webhooks.add(p);
  }

  /** Should the loop stop now? Checked between pages / inputs. */
  private async interrupted(job: Job): Promise<Outcome | null> {
    if (await this.store.isCancelRequested(job.id)) return "cancelled";
    if (this.stopping) return "stopped";
    return null;
  }

  private async fetch(platform: PlatformId, op: Operation, value: string, cursor: string | null) {
    const call = CALLS[op][platform];
    if (!call) throw new ApiError("not_supported", `${op} is not available for ${platform}`, platform);
    const params: Record<string, string | undefined> = { ...call.extra, [call.param]: value };
    if (cursor && call.cursor) params.cursor = cursor;

    for (let attempt = 0; ; attempt++) {
      try {
        const { data } = await this.scrape.getJson(platform, call.path, params, { cache: false });
        return { data, pages: call.cursor };
      } catch (err) {
        const retryable = err instanceof ApiError && TRANSIENT.includes(err.code);
        if (!retryable || attempt >= this.cfg.retries || this.stopping) throw err;
        await sleep(this.cfg.retryBaseMs * 2.5 ** attempt);
      }
    }
  }

  private async runPaged(job: Job): Promise<Outcome> {
    const op = OPERATION[job.type];
    const platform = job.platform!;
    const target = job.target!;

    // On resume, don't store again what the previous run already stored.
    const seen = new Set<string>();
    if (job.progress.items > 0) {
      for (const item of await this.store.results(job.id, 0, job.progress.items)) {
        const id = (item as { id?: unknown }).id;
        if (typeof id === "string") seen.add(id);
      }
    }
    let emptyPages = 0;

    for (;;) {
      if (job.progress.items >= job.limit) {
        job.stop_reason = "limit_reached";
        return "done";
      }
      const stop = await this.interrupted(job);
      if (stop) return stop;

      const { data, pages } = await this.fetch(platform, op, target, job.cursor);
      const page = normalize(op, platform, data) as Page<{ id: string | null }>;

      const fresh = page.items.filter((item) => {
        if (!item.id) return true;
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
      const room = job.limit - job.progress.items;
      const kept = fresh.slice(0, room);
      job.progress.items = await this.store.appendResults(job.id, kept);
      job.progress.pages += 1;
      job.progress.platform_total = page.total ?? job.progress.platform_total;
      job.cursor = page.next_cursor;
      job.heartbeat_at = now();
      await this.store.save(job);

      if (job.progress.items >= job.limit) {
        job.stop_reason = "limit_reached";
        return "done";
      }
      if (!pages || !page.has_more || !page.next_cursor) {
        job.stop_reason = "no_more_pages";
        return "done";
      }
      emptyPages = kept.length === 0 ? emptyPages + 1 : 0;
      if (emptyPages >= 3) {
        job.stop_reason = "no_new_items"; // the platform keeps sending pages we already have
        return "done";
      }
      await sleep(this.cfg.pageDelayMs);
    }
  }

  private async runBulk(job: Job): Promise<Outcome> {
    const op = OPERATION[job.type];
    const inputs = job.inputs!;

    while (job.progress.inputs_done < inputs.length) {
      const stop = await this.interrupted(job);
      if (stop) return stop;

      const input = inputs[job.progress.inputs_done]!;
      const result = await this.lookup(job, op, input);
      if (!result.ok) job.progress.inputs_failed += 1;
      job.progress.items = await this.store.appendResults(job.id, [result]);
      job.progress.inputs_done += 1;
      job.heartbeat_at = now();
      await this.store.save(job);

      if (job.progress.inputs_done < inputs.length) await sleep(this.cfg.pageDelayMs);
    }
    job.stop_reason = "all_inputs_done";
    return "done";
  }

  /** One bulk input; failures are recorded in the result, not thrown. */
  private async lookup(job: Job, op: Operation, input: string): Promise<BulkResult> {
    let platform: PlatformId | null = job.platform;
    let value = input;
    const found = detect(input); // null for plain usernames / ids
    if (found) {
      platform = found.platform;
      const wanted = op === "profile" ? "profile" : "post";
      if (found.type !== wanted) {
        if (wanted === "profile" && found.username) value = found.username;
        else return { input, platform, ok: false, error: { code: "bad_request", message: `This is a ${found.type} link, the job needs ${wanted} links` } };
      }
    }
    if (!platform) {
      return { input, platform: null, ok: false, error: { code: "bad_request", message: "Not a supported link, and the job has no platform" } };
    }
    try {
      const { data } = await this.fetch(platform, op, value, null);
      return { input, platform, ok: true, data: normalize(op, platform, data) };
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError("internal_error", "Unexpected failure");
      if (this.stopping && TRANSIENT.includes(e.code)) throw e; // let the restart retry it
      return { input, platform, ok: false, error: { code: e.code, message: e.message } };
    }
  }
}

/** What clients see: internal fields (owner, cursor, heartbeat) left out. */
export function publicJob(job: Job) {
  return {
    id: job.id,
    type: job.type,
    status: job.status,
    platform: job.platform,
    ...(job.inputs ? { inputs_count: job.inputs.length } : { target: job.target }),
    limit: job.limit,
    progress: job.progress,
    stop_reason: job.stop_reason,
    error: job.error,
    webhook: job.webhook,
    created_at: job.created_at,
    started_at: job.started_at,
    finished_at: job.finished_at,
    expires_at: job.expires_at,
    links: {
      self: `/v1/jobs/${job.id}`,
      results: `/v1/jobs/${job.id}/results`,
      csv: `/v1/jobs/${job.id}/results?format=csv`,
      ndjson: `/v1/jobs/${job.id}/results?format=ndjson`,
    },
  };
}
