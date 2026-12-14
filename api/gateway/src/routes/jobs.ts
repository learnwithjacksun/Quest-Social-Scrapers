import { randomBytes } from "node:crypto";
import type { RouteRateLimit } from "../accounts/plans.js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { JobsConfig, WebhooksConfig } from "../config.js";
import { ApiError } from "../errors.js";
import { toCsv } from "../jobs/csv.js";
import { OPERATION, type JobRunner, publicJob } from "../jobs/runner.js";
import type { JobStore } from "../jobs/store.js";
import { ACTIVE, BULK_TYPES, JOB_TYPES, type Job, type JobType, PAGED_TYPES } from "../jobs/types.js";
import { assertPublicHost, validateWebhookUrl } from "../jobs/webhook.js";
import { detect } from "../unified/detect.js";
import { ALL_PLATFORMS, platformFromName, supports } from "../unified/operations.js";
import type { PlatformId } from "../unified/types.js";

export interface JobRoutesOptions {
  store: JobStore;
  runner: JobRunner;
  jobs: JobsConfig;
  webhooks: WebhooksConfig;
  rateLimit: RouteRateLimit;
  /** Most queued + running jobs for this caller (follows their plan). */
  maxActive: (req: FastifyRequest) => number;
}

const TARGET_FIELD: Record<(typeof PAGED_TYPES)[number], "id" | "user" | "q"> = {
  comments: "id",
  user_posts: "user",
  search: "q",
};
const LINK_KIND = { comments: "post", user_posts: "profile" } as const;

const owner = (req: FastifyRequest) => req.apiKeyName ?? "default";
const newId = () => `job_${randomBytes(12).toString("base64url")}`;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

export async function jobRoutes(app: FastifyInstance, opts: JobRoutesOptions) {
  const { store, runner, jobs: cfg } = opts;
  app.setValidatorCompiler(() => () => true); // schemas below are for the docs; checks are in code
  const config = { rateLimit: opts.rateLimit };

  async function ownJob(req: FastifyRequest): Promise<Job> {
    const { id } = req.params as { id: string };
    const job = await store.get(id);
    // someone else's job is "not found", not "forbidden": ids don't leak
    if (!job || job.owner !== owner(req)) throw new ApiError("not_found", `No job ${id}`);
    return job;
  }

  // ---- create ----------------------------------------------------------------------
  app.post("/jobs", { config, schema: createDocs }, async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const type = str(body.type) as JobType | undefined;
    if (!type || !JOB_TYPES.includes(type)) {
      throw new ApiError("bad_request", `type must be one of: ${JOB_TYPES.join(", ")}`);
    }

    const platformName = str(body.platform);
    let platform: PlatformId | null = null;
    if (platformName) {
      platform = platformFromName(platformName) ?? null;
      if (!platform) throw new ApiError("bad_request", `Unknown platform "${platformName}". Use: ${ALL_PLATFORMS.join(", ")} (or x)`);
    }

    const job: Job = {
      id: newId(),
      owner: owner(req),
      type,
      status: "queued",
      platform,
      target: null,
      inputs: null,
      limit: 0,
      progress: { items: 0, pages: 0, inputs_done: 0, inputs_failed: 0, platform_total: null },
      cursor: null,
      stop_reason: null,
      error: null,
      webhook: null,
      created_at: new Date().toISOString(),
      started_at: null,
      finished_at: null,
      heartbeat_at: null,
      expires_at: new Date(Date.now() + cfg.retentionHours * 3600_000).toISOString(),
    };

    if ((PAGED_TYPES as readonly string[]).includes(type)) {
      const paged = type as (typeof PAGED_TYPES)[number];
      const field = TARGET_FIELD[paged];
      const url = str(body.url);
      let target = str(body[field]);
      if (url && paged !== "search") {
        const found = detect(url);
        if (!found) throw new ApiError("not_supported", "url is not a link to a supported platform");
        if (platform && platform !== found.platform) {
          throw new ApiError("bad_request", `The link is a ${found.platform} link but platform=${platformName}`);
        }
        const kind = LINK_KIND[paged];
        if (found.type === kind) target = url;
        else if (kind === "profile" && found.username) target = found.username;
        else throw new ApiError("bad_request", `That link points at a ${found.type}, this job needs a ${kind} link`);
        job.platform = platform = found.platform;
      }
      if (!target) throw new ApiError("bad_request", `Missing ${field}${paged === "search" ? "" : " (or url)"}`);
      if (!platform) throw new ApiError("bad_request", `Missing platform (${ALL_PLATFORMS.join(", ")})`);
      if (!supports(OPERATION[paged], platform)) {
        throw new ApiError("not_supported", `${paged} jobs are not available for ${platform}`, platform);
      }
      const limit = body.limit === undefined ? 1000 : Number(body.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > cfg.maxItems) {
        throw new ApiError("bad_request", `limit must be a whole number from 1 to ${cfg.maxItems}`);
      }
      job.target = target;
      job.limit = limit;
    } else {
      const raw = body.inputs;
      if (!Array.isArray(raw) || raw.length === 0) {
        throw new ApiError("bad_request", "inputs must be a non-empty list of usernames, ids or links");
      }
      if (raw.length > cfg.maxInputs) throw new ApiError("bad_request", `At most ${cfg.maxInputs} inputs per job`);
      const inputs = [...new Set(raw.map((i) => (typeof i === "string" ? i.trim() : "")).filter(Boolean))];
      if (inputs.length === 0) throw new ApiError("bad_request", "inputs must contain strings");
      if (!platform) {
        const notLinks = inputs.filter((i) => !detect(i));
        if (notLinks.length) {
          throw new ApiError(
            "bad_request",
            `Without platform, every input must be a link; these aren't: ${notLinks.slice(0, 3).join(", ")}${notLinks.length > 3 ? ", ..." : ""}`,
          );
        }
      }
      job.inputs = inputs;
      job.limit = inputs.length;
    }

    const webhook = str(body.webhook);
    if (webhook) {
      const url = validateWebhookUrl(webhook);
      await assertPublicHost(url, opts.webhooks).catch((err) => {
        throw err instanceof ApiError ? err : new ApiError("bad_request", `webhook host can't be resolved: ${url.hostname}`);
      });
      job.webhook = { url: url.toString(), status: "pending", attempts: 0, last_error: null };
    }

    const active = (await store.list(job.owner, 500)).filter((j) => ACTIVE.includes(j.status));
    const maxActive = opts.maxActive(req);
    if (active.length >= maxActive) {
      throw new ApiError(
        "rate_limited",
        `${active.length} jobs are already queued or running for this key (max ${maxActive}). Wait for one to finish or cancel one.`,
      );
    }

    await store.create(job);
    await store.enqueue(job.id);
    runner.kick();
    return reply.status(202).send(publicJob(job));
  });

  // ---- read ------------------------------------------------------------------------
  app.get("/jobs", { config, schema: { tags: ["Jobs"], summary: "List your jobs (newest first)" } }, async (req) => {
    const jobs = await store.list(owner(req), 100);
    return { jobs: jobs.map(publicJob) };
  });

  app.get("/jobs/:id", { config, schema: { tags: ["Jobs"], summary: "Job status and progress", params: idParam } }, async (req) =>
    publicJob(await ownJob(req)),
  );

  app.get("/jobs/:id/results", { config, schema: resultsDocs }, async (req, reply) => {
    const job = await ownJob(req);
    const q = req.query as Record<string, string | undefined>;
    const format = (q.format ?? "json").toLowerCase();
    const total = await store.resultCount(job.id);

    if (format === "json") {
      const offset = Math.max(0, Number.parseInt(q.offset ?? "0", 10) || 0);
      const limit = Math.min(1000, Math.max(1, Number.parseInt(q.limit ?? "100", 10) || 100));
      const items = await store.results(job.id, offset, limit);
      const next = offset + items.length;
      return {
        job_id: job.id,
        status: job.status,
        total,
        offset,
        count: items.length,
        next_offset: next < total ? next : null,
        items,
      };
    }

    if (format !== "csv" && format !== "ndjson") throw new ApiError("bad_request", "format must be json, csv or ndjson");
    const items: unknown[] = [];
    for (let offset = 0; offset < total; offset += 5000) items.push(...(await store.results(job.id, offset, 5000)));
    const name = `${job.id}-${job.type}`;
    if (format === "csv") {
      return reply
        .header("content-type", "text/csv; charset=utf-8")
        .header("content-disposition", `attachment; filename="${name}.csv"`)
        .send(toCsv(items));
    }
    return reply
      .header("content-type", "application/x-ndjson; charset=utf-8")
      .header("content-disposition", `attachment; filename="${name}.ndjson"`)
      .send(items.map((i) => JSON.stringify(i)).join("\n") + (items.length ? "\n" : ""));
  });

  // ---- cancel / delete -------------------------------------------------------------
  app.delete(
    "/jobs/:id",
    {
      config,
      schema: {
        tags: ["Jobs"],
        summary: "Cancel a job, or delete a finished one",
        description:
          "Queued or running: the job stops after its current page and keeps what it collected (status cancelled). " +
          "Finished: the job and its results are deleted (204).",
        params: idParam,
      },
    },
    async (req, reply) => {
      const job = await ownJob(req);
      if (ACTIVE.includes(job.status)) {
        await store.requestCancel(job.id);
        return reply.status(202).send({ ...publicJob(job), cancel_requested: true });
      }
      await store.remove(job.id);
      return reply.status(204).send();
    },
  );
}

// ---- docs ------------------------------------------------------------------------------

const idParam = { type: "object", properties: { id: { type: "string" } }, required: ["id"] } as const;

const createDocs = {
  tags: ["Jobs"],
  summary: "Start a background job",
  description: [
    "For pulls too big for one request. Answers 202 at once; poll `GET /v1/jobs/{id}` or pass a `webhook`.",
    "",
    "**Paged jobs** collect up to `limit` items, page after page:",
    "- `comments`: `platform` + `id`, or `url` of a post",
    "- `user_posts`: `platform` + `user`, or `url` of a profile",
    "- `search`: `platform` + `q` (not on X)",
    "",
    "**Bulk jobs** look up each of `inputs` (usernames / ids with `platform`, or links from any platform):",
    "- `profiles`, `posts`",
    "",
    "Results are Posts, Comments, or `{input, platform, ok, data | error}` for bulk jobs.",
    "When the job ends, `webhook` gets a POST `{event: job.completed | job.failed, job}`, " +
      "signed with `X-Signature: sha256=HMAC(WEBHOOK_SECRET, X-Timestamp + '.' + body)` when a secret is set.",
  ].join("\n"),
  body: {
    type: "object",
    required: ["type"],
    properties: {
      type: { type: "string", enum: JOB_TYPES },
      platform: { type: "string", description: "tiktok, youtube, x, instagram or threads" },
      id: { type: "string", description: "comments: post id or link" },
      user: { type: "string", description: "user_posts: username or profile link" },
      q: { type: "string", description: "search: keywords" },
      url: { type: "string", description: "comments / user_posts: a link instead of platform + id / user" },
      limit: { type: "integer", minimum: 1, default: 1000, description: "Paged jobs: most items to collect" },
      inputs: {
        type: "array",
        items: { type: "string" },
        description: `Bulk jobs (${BULK_TYPES.join(", ")}): what to look up`,
      },
      webhook: { type: "string", description: "URL to POST to when the job completes or fails" },
    },
  },
} as const;

const resultsDocs = {
  tags: ["Jobs"],
  summary: "Job results (also while it runs)",
  description:
    "format=json pages with offset/limit (max 1000). format=csv or ndjson downloads everything collected so far.",
  params: idParam,
  querystring: {
    type: "object",
    properties: {
      format: { type: "string", enum: ["json", "csv", "ndjson"], default: "json" },
      offset: { type: "integer", minimum: 0, default: 0 },
      limit: { type: "integer", minimum: 1, maximum: 1000, default: 100 },
    },
  },
} as const;
