import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest } from "fastify";
import { Redis } from "ioredis";
import { makeMailer } from "./accounts/email.js";
import { requestLimits } from "./accounts/plans.js";
import { AccountsService } from "./accounts/service.js";
import type { UsageKind } from "./accounts/usage.js";
import { makeAuthHook } from "./auth.js";
import { type DownloadTools, DownloadService } from "./downloads/service.js";
import { DownloadTokens } from "./downloads/tokens.js";
import { available, command } from "./downloads/tools.js";
import { type Cache, MemoryCache, NoCache, RedisCache } from "./cache.js";
import { Catalog } from "./catalog/catalog.js";
import type { Config } from "./config.js";
import { ApiError, errorSchema } from "./errors.js";
import { JobRunner } from "./jobs/runner.js";
import { type JobStore, MemoryJobStore, RedisJobStore } from "./jobs/store.js";
import { PLATFORMS, type Platform } from "./platforms.js";
import { catalogRoutes } from "./routes/catalog.js";
import { downloadRoutes, signedDownloadRoutes } from "./routes/downloads.js";
import { jobRoutes } from "./routes/jobs.js";
import { accountRoutes, authRoutes } from "./routes/keys.js";
import { scraperRoutes } from "./routes/scrapers.js";
import { unifiedRoutes } from "./routes/unified.js";
import { ScrapeService } from "./scrape.js";
import { Upstream } from "./upstream.js";

export const VERSION = "0.1.0";

export interface BuildOptions {
  /** Override the platform list (tests). */
  platforms?: Platform[];
  /** Override the cache (tests). */
  cache?: Cache;
  /** Override the job store (tests). */
  jobStore?: JobStore;
  /** How often usage counts are written to MongoDB (tests use a short interval). */
  usageFlushMs?: number;
  /** ffmpeg / yt-dlp to use, instead of detecting them (tests). */
  downloadTools?: DownloadTools;
  logger?: boolean;
}

export async function buildApp(config: Config, opts: BuildOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger === false ? false : { level: config.logLevel },
    trustProxy: config.trustProxy,
    // signed download links carry their ticket in the path (/v1/download/<token>)
    routerOptions: { maxParamLength: 4096 },
    genReqId: (req) => {
      const given = req.headers["x-request-id"];
      return typeof given === "string" && /^[\w.-]{1,64}$/.test(given) ? given : randomUUID();
    },
  });

  // ---- shared infrastructure ---------------------------------------------------------
  const redis = config.redisUrl ? new Redis(config.redisUrl, { lazyConnect: false, maxRetriesPerRequest: 2 }) : undefined;
  redis?.on("error", (err) => app.log.warn({ err: err.message }, "redis error"));

  const cache: Cache =
    opts.cache ??
    (!config.cache.enabled ? new NoCache() : redis ? new RedisCache(redis) : new MemoryCache(config.cache.maxMemoryEntries));

  const platforms = opts.platforms ?? PLATFORMS;
  const upstreams = new Map(
    platforms
      .filter((p) => config.upstreams[p.id])
      .map((p) => [p.id, new Upstream(p.id, config.upstreams[p.id]!, config.upstreamTimeoutMs)]),
  );

  const scrape = new ScrapeService(upstreams, cache);
  const catalog = new Catalog(platforms);
  const jobStore: JobStore = opts.jobStore ?? (redis ? new RedisJobStore(redis) : new MemoryJobStore());
  const runner = new JobRunner(jobStore, scrape, config.jobs, config.webhooks, app.log);
  app.decorate("jobRunner", runner);

  // self-serve keys by email (MongoDB + Brevo); off without MONGODB_URI
  const accounts = config.accounts.mongoUri
    ? new AccountsService(config.accounts, makeMailer(config.accounts, app.log), app.log, { usageFlushMs: opts.usageFlushMs })
    : undefined;
  app.decorate("accounts", accounts);

  // downloads: ffmpeg joins YouTube video + audio, yt-dlp is TikTok's fallback; both optional
  const ffmpegCmd = command(config.downloads.ffmpegPath);
  const ytdlpCmd = command(config.downloads.ytdlpPath);
  // detected in the background (once per process) so startup doesn't wait for two program launches
  const toolsReady: Promise<DownloadTools> = opts.downloadTools
    ? Promise.resolve(opts.downloadTools)
    : Promise.all([available(ffmpegCmd, "-version"), available(ytdlpCmd, "--version")]).then(([f, y]) => ({
        ffmpeg: f ? ffmpegCmd : null,
        ytdlp: y ? ytdlpCmd : null,
      }));
  const tokens = new DownloadTokens(config.downloads.tokenSecret, config.downloads.linkTtlMin);
  const downloads = new DownloadService(scrape, config.downloads, toolsReady, tokens, accounts, app.log);
  app.decorate("downloads", downloads);

  app.addHook("onReady", async () => {
    runner.start();
    // not awaited: a slow database must not stop the server from starting (static keys work
    // meanwhile; key requests wait for the connection themselves)
    void accounts?.start().catch(() => {});
    if (accounts?.mailerKind === "log") app.log.warn("No BREVO_API_KEY: email codes are written to this log instead of being sent");
    if (tokens.ephemeral) app.log.warn("No DOWNLOAD_TOKEN_SECRET / KEY_ENCRYPTION_SECRET: download links stop working when the server restarts");
    void downloads.tools().then((t) => {
      if (!t.ffmpeg) app.log.warn(`ffmpeg not found (${config.downloads.ffmpegPath}): YouTube downloads above 360p and mp3 are off`);
      if (!t.ytdlp) app.log.warn(`yt-dlp not found (${config.downloads.ytdlpPath}): no fallback for TikTok videos`);
    });
  });
  app.addHook("onClose", async () => {
    await runner.stop(); // running jobs pause after their current page and resume on the next start
    await accounts?.stop();
    await jobStore.close();
    await cache.close();
    redis?.disconnect();
  });
  app.addHook("onSend", async (req, reply) => {
    reply.header("x-request-id", req.id);
  });

  app.addSchema(errorSchema);

  // ---- errors: one shape for everything ----------------------------------------------
  app.setErrorHandler((err: FastifyError | ApiError, req, reply) => {
    let apiErr: ApiError;
    if (err instanceof ApiError) {
      apiErr = err;
    } else if ((err as FastifyError).validation) {
      apiErr = new ApiError("bad_request", err.message);
    } else if ((err as FastifyError).statusCode === 429) {
      apiErr = new ApiError("rate_limited", err.message);
    } else if ((err as FastifyError).statusCode && (err as FastifyError).statusCode! < 500) {
      apiErr = new ApiError("bad_request", err.message);
    } else {
      req.log.error({ err }, "unhandled error");
      apiErr = new ApiError("internal_error", "Something went wrong in the gateway");
    }
    if (apiErr.status >= 500) req.log.warn({ code: apiErr.code, platform: apiErr.platform }, apiErr.message);
    return reply.status(apiErr.status).send(apiErr.toBody(req.id));
  });

  app.setNotFoundHandler((req, reply) => {
    const e = new ApiError(
      "route_not_found",
      `No endpoint at ${req.method} ${req.url.split("?")[0]}. See /docs for the full list.`,
    );
    return reply.status(404).send(e.toBody(req.id));
  });

  // ---- plugins ------------------------------------------------------------------------
  await app.register(helmet, {
    contentSecurityPolicy: false, // JSON API; the only page is the bundled Swagger UI
    crossOriginResourcePolicy: { policy: "cross-origin" }, // download links are used from the web app
  });
  await app.register(cors, {
    origin: config.corsOrigin,
    methods: ["GET", "HEAD", "POST", "DELETE"], // DELETE: cancelling jobs from a browser app
    // let browser clients read these (cache status, request id, rate-limit budget)
    exposedHeaders: [
      "x-cache",
      "x-platform",
      "x-request-id",
      "x-ratelimit-limit",
      "x-ratelimit-remaining",
      "x-ratelimit-reset",
      "retry-after",
      "content-disposition",
    ],
  });

  await app.register(rateLimit, {
    global: false,
    hook: "preHandler", // after auth (onRequest), so limits are per API key
    ...(redis ? { redis, nameSpace: "ratelimit:" } : {}),
    keyGenerator: (req) => req.apiKeyName ?? req.ip,
    errorResponseBuilder: (_req, ctx) =>
      new ApiError("rate_limited", `Rate limit exceeded: ${ctx.max} requests per ${ctx.after}. Retry later.`),
  });

  await app.register(swagger, {
    // name shared schemas by their $id (Profile, Post, ...) instead of def-0, def-1, ...
    refResolver: {
      buildLocalReference: (json, _baseUri, _fragment, i) => (typeof json.$id === "string" ? json.$id : `def-${i}`),
    },
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "Social Scraper API",
        version: VERSION,
        description:
          "One API for public TikTok, YouTube, X (Twitter), Instagram and Threads data, plus Yandex and DuckDuckGo search.\n\n" +
          "Authenticate with the `X-API-Key` header. Successful responses are the scrapers' JSON, " +
          "passed through unchanged; errors always have the shape `{ error: { code, message, ... } }`.\n\n" +
          "Responses are cached (see the `X-Cache` header); send `Cache-Control: no-cache` to force a fresh scrape.",
      },
      ...(config.publicUrl ? { servers: [{ url: config.publicUrl }] } : {}),
      components: {
        securitySchemes: {
          ApiKey: { type: "apiKey", in: "header", name: "X-API-Key" },
        },
      },
      security: [{ ApiKey: [] }],
      tags: [
        {
          name: "Catalog",
          description:
            "Pick a platform, see its actions (search, channel details, ...) with their params, run one.",
        },
        {
          name: "Unified",
          description:
            "The same request and response shape on every platform: Profile, Post, Comment and pages of them.",
        },
        {
          name: "Account",
          description: "Sign in with an email code; manage your API keys and see your usage.",
        },
        {
          name: "Downloads",
          description: "Media files of any post: list them (/v1/media), then download one, its audio, or a ZIP of all.",
        },
        {
          name: "Jobs",
          description: "Background jobs for big pulls (thousands of comments, bulk lookups), with webhooks.",
        },
        { name: "Meta" },
        ...platforms.map((p) => ({ name: p.label, description: `Platform-specific endpoints. Scraper: ${p.repo}` })),
      ],
    },
  });
  await app.register(swaggerUi, { routePrefix: "/docs", uiConfig: { docExpansion: "none", deepLinking: true } });

  // ---- public routes ------------------------------------------------------------------
  app.get("/", { schema: { hide: true } }, async () => ({
    name: "Social Scraper API",
    version: VERSION,
    docs: "/docs",
    openapi: "/docs/json",
    start_here: {
      get_a_key: "Sign in on the web app, or POST /v1/auth/request-code {email} then /v1/auth/verify {email, code}",
      catalog: "/v1/catalog",
      run: "/v1/run?platform=youtube&action=search&query=lofi",
      unified: "/v1/profiles?platform=all&user=nasa",
      jobs: "/v1/jobs",
      download: "/v1/media?url=<post link>",
    },
    platforms: platforms.map((p) => ({
      id: p.id,
      aliases: p.aliases,
      label: p.label,
      endpoints: p.endpoints.length,
      base: `/v1/${p.id}`,
    })),
  }));

  // For keep-alive pingers and the host's health check: answers at once and touches
  // nothing (no scrapers, no database). /health is the detailed one.
  app.get("/ping", { schema: { hide: true }, logLevel: "warn" }, async () => ({
    status: "ok",
    uptime_seconds: Math.round(process.uptime()),
  }));

  app.get("/health", { schema: { hide: true } }, async () => {
    const checks = await Promise.all(
      [...upstreams.values()].map(async (u) => [u.platform, await u.health()] as const),
    );
    const scrapers = Object.fromEntries(checks);
    const down = checks.filter(([, h]) => !h.ok).map(([p]) => p);
    return {
      status: down.length === 0 ? "ok" : down.length === checks.length ? "down" : "degraded",
      version: VERSION,
      cache: cache.kind,
      jobs: { store: jobStore.kind, running: runner.running },
      accounts: accounts ? await accounts.health() : "off",
      downloads: await downloads.tools(),
      scrapers,
    };
  });

  // getting a key needs no key; a signed download link is its own credential
  await app.register(authRoutes, { prefix: "/v1/auth", accounts });
  await app.register(signedDownloadRoutes, { prefix: "/v1/download", downloads });

  // ---- /v1 (authenticated) ------------------------------------------------------------
  await app.register(
    async (v1) => {
      v1.addHook("onRequest", makeAuthHook(config.apiKeys, config.authDisabled, accounts));
      if (accounts) {
        v1.addHook("onResponse", async (req, reply) => {
          if (!req.account) return;
          const kind = usageKind(req.routeOptions.url ?? "");
          if (!kind) return;
          const platform = reply.getHeader("x-platform");
          accounts.usage.record(req.account.email, kind, typeof platform === "string" ? platform : undefined, reply.statusCode >= 400);
        });
      }

      v1.get(
        "/platforms",
        { schema: { tags: ["Meta"], summary: "List platforms and their endpoints" } },
        async () => ({
          platforms: platforms.map((p) => ({
            id: p.id,
            label: p.label,
            aliases: p.aliases,
            source: p.repo,
            endpoints: p.endpoints.map((e) => ({
              path: `/v1/${p.id}${e.path}`,
              title: e.title,
              description: e.description,
              params: e.params,
            })),
          })),
        }),
      );

      // the limit follows the caller's plan (free for everyone for now)
      const rateLimit = {
        max: (req: FastifyRequest) => requestLimits(req, config).rateLimitMax,
        timeWindow: config.rateLimit.window,
      };
      await v1.register(accountRoutes, { accounts, rateLimit });
      await v1.register(downloadRoutes, { downloads, rateLimit });
      await v1.register(catalogRoutes, { catalog, scrape, rateLimit });
      await v1.register(unifiedRoutes, { scrape, rateLimit });
      await v1.register(jobRoutes, {
        store: jobStore,
        runner,
        jobs: config.jobs,
        webhooks: config.webhooks,
        rateLimit,
        maxActive: (req) => requestLimits(req, config).maxActiveJobs,
      });
      await v1.register(scraperRoutes, { platforms, scrape, rateLimit });
    },
    { prefix: "/v1" },
  );

  return app;
}

/** Which bucket a /v1 route counts in for usage; null = not counted (account routes). */
function usageKind(url: string): UsageKind | null {
  if (url.startsWith("/v1/run")) return "run";
  if (url.startsWith("/v1/catalog")) return "catalog";
  if (url.startsWith("/v1/jobs")) return "jobs";
  if (url.startsWith("/v1/media")) return "media";
  // downloads are counted when the file is done, with their bytes (DownloadService)
  if (url.startsWith("/v1/download")) return null;
  if (url.startsWith("/v1/me") || url.startsWith("/v1/account") || url === "/v1/platforms") return null;
  if (/^\/v1\/(profiles|posts|users\/posts|search|resolve)(\/|$)/.test(url)) return "unified";
  return url.startsWith("/v1/") ? "platform" : null;
}

declare module "fastify" {
  interface FastifyInstance {
    jobRunner: JobRunner;
    accounts: AccountsService | undefined;
    downloads: DownloadService;
  }
}
