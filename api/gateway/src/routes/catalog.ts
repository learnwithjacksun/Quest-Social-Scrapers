import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { RouteRateLimit } from "../accounts/plans.js";
import type { Action, Catalog } from "../catalog/catalog.js";
import { ApiError } from "../errors.js";
import { type ScrapeService, wantsFresh } from "../scrape.js";

export interface CatalogRoutesOptions {
  catalog: Catalog;
  scrape: ScrapeService;
  rateLimit: RouteRateLimit;
}

/** Query params of GET /v1/run that are not action params. */
const RUN_KEYS = new Set(["platform", "action", "api_key"]);

/**
 * Pick a platform -> see its actions -> run one.
 *
 *   GET  /v1/catalog                       platforms
 *   GET  /v1/catalog/:platform             its actions, by category
 *   GET  /v1/catalog/:platform/:action     one action and its params
 *   GET  /v1/run?platform=&action=&...     run it (params as query)
 *   POST /v1/run {platform, action, params}
 */
export async function catalogRoutes(app: FastifyInstance, opts: CatalogRoutesOptions) {
  const { catalog, scrape } = opts;
  app.setValidatorCompiler(() => () => true); // schemas are for the docs; checks are in code
  const config = { rateLimit: opts.rateLimit };

  const platformOr404 = (name: string) => {
    const p = catalog.platform(name);
    if (!p) {
      throw new ApiError("route_not_found", `Unknown platform "${name}". Platforms: ${catalog.platforms.map((x) => x.id).join(", ")} (or x)`);
    }
    return p;
  };
  const actionOr404 = (platform: string, action: string) => {
    const p = platformOr404(platform);
    const a = catalog.action(p.id, action);
    if (!a) throw new ApiError("route_not_found", `${p.label} has no action "${action}". See /v1/catalog/${p.id} for the list.`, p.id);
    return a;
  };

  app.get(
    "/catalog",
    { config, schema: { tags: ["Catalog"], summary: "List platforms", description: "Step 1: the platforms, with their action counts and categories." } },
    async () => ({ platforms: catalog.summary() }),
  );

  app.get(
    "/catalog/:platform",
    {
      config,
      schema: {
        tags: ["Catalog"],
        summary: "List a platform's actions",
        description: "Step 2: everything this platform can do, grouped by category, with params and examples.",
        params: { type: "object", properties: { platform: { type: "string" } } },
      },
    },
    async (req) => platformOr404((req.params as { platform: string }).platform),
  );

  app.get(
    "/catalog/:platform/:action",
    {
      config,
      schema: {
        tags: ["Catalog"],
        summary: "Describe one action",
        params: { type: "object", properties: { platform: { type: "string" }, action: { type: "string" } } },
      },
    },
    async (req) => {
      const { platform, action } = req.params as { platform: string; action: string };
      return actionOr404(platform, action);
    },
  );
  // the path form of an action id: /v1/catalog/youtube/videos/transcript
  app.get("/catalog/:platform/*", { config, schema: { hide: true } }, async (req) => {
    const params = req.params as { platform: string; "*": string };
    return actionOr404(params.platform, params["*"]);
  });

  const run = async (req: FastifyRequest, reply: FastifyReply, platform: unknown, action: unknown, rawParams: Record<string, unknown>) => {
    if (typeof platform !== "string" || !platform.trim()) throw new ApiError("bad_request", "Missing platform");
    if (typeof action !== "string" || !action.trim()) throw new ApiError("bad_request", `Missing action. See /v1/catalog/${platform}`);
    const a = actionOr404(platform, action);
    const params = checkParams(a, rawParams);

    const result = await scrape.get(a.platform, a.path, params, { bypassCache: wantsFresh(req.headers) });
    let data: unknown;
    try {
      data = JSON.parse(result.body);
    } catch {
      throw new ApiError("upstream_error", `The ${a.platform} scraper returned invalid JSON`, a.platform);
    }
    const next = a.paginated ? (data as { next_cursor?: unknown })?.next_cursor : undefined;
    reply
      .header("content-type", "application/json; charset=utf-8")
      .header("x-platform", a.platform)
      .header("x-cache", result.cache);
    return reply.send(
      JSON.stringify({
        platform: a.platform,
        action: a.id,
        endpoint: a.endpoint,
        params,
        ...(typeof next === "string" && next ? { next_cursor: next } : {}),
        data,
      }),
    );
  };

  app.get("/run", { config, schema: runGetDocs }, async (req, reply) => {
    const q = req.query as Record<string, unknown>;
    const params = Object.fromEntries(Object.entries(q).filter(([k]) => !RUN_KEYS.has(k)));
    return run(req, reply, q.platform, q.action, params);
  });

  app.post("/run", { config, schema: runPostDocs }, async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const params = body.params ?? {};
    if (typeof params !== "object" || Array.isArray(params)) throw new ApiError("bad_request", "params must be an object");
    return run(req, reply, body.platform, body.action, params as Record<string, unknown>);
  });
}

/**
 * Turns caller values into the strings the scraper takes, and catches mistakes
 * here with a clear message: unknown names, missing required params, values
 * outside a fixed list.
 */
function checkParams(action: Action, raw: Record<string, unknown>): Record<string, string> {
  const allowed = new Map(action.params.map((p) => [p.name, p]));
  const out: Record<string, string> = {};
  const unknown: string[] = [];

  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined || value === null || value === "") continue;
    const spec = allowed.get(name);
    if (!spec) {
      unknown.push(name);
      continue;
    }
    let text: string;
    if (Array.isArray(value)) text = value.map(String).join(",");
    else if (typeof value === "object") throw new ApiError("bad_request", `${name} must be a text, number or true/false value`, action.platform);
    else text = String(value).trim();
    if (!text) continue;
    if (spec.enum && !spec.enum.includes(text.toLowerCase())) {
      throw new ApiError("bad_request", `${name} must be one of: ${spec.enum.join(", ")}`, action.platform, {
        [name]: [`Must be one of: ${spec.enum.join(", ")}`],
      });
    }
    out[name] = text;
  }

  if (unknown.length) {
    throw new ApiError(
      "bad_request",
      `Unknown param${unknown.length > 1 ? "s" : ""} for ${action.platform} ${action.id}: ${unknown.join(", ")}. ` +
        `Allowed: ${action.params.map((p) => p.name).join(", ") || "none"}`,
      action.platform,
      { unknown, allowed: action.params.map((p) => p.name) },
    );
  }
  const missing = action.params.filter((p) => p.required && !out[p.name]).map((p) => p.name);
  if (missing.length) {
    throw new ApiError(
      "bad_request",
      `Missing required param${missing.length > 1 ? "s" : ""} for ${action.platform} ${action.id}: ${missing.join(", ")}`,
      action.platform,
      Object.fromEntries(missing.map((m) => [m, ["Missing data for required field."]])),
    );
  }
  return out;
}

const runGetDocs = {
  tags: ["Catalog"],
  summary: "Run an action (query string)",
  description:
    "Step 3: `?platform=youtube&action=search&query=lofi`. Every query param other than platform and action " +
    "is passed to the action. Answers `{platform, action, endpoint, params, next_cursor?, data}`.",
  querystring: {
    type: "object",
    required: ["platform", "action"],
    properties: {
      platform: { type: "string", description: "tiktok, youtube, x, instagram or threads" },
      action: { type: "string", description: "An action id from /v1/catalog/{platform}, e.g. search or videos.details" },
    },
    additionalProperties: { type: "string" },
  },
} as const;

const runPostDocs = {
  tags: ["Catalog"],
  summary: "Run an action (JSON body)",
  description: "Same as GET /v1/run, with the params in a JSON body.",
  body: {
    type: "object",
    required: ["platform", "action"],
    properties: {
      platform: { type: "string", example: "youtube" },
      action: { type: "string", example: "search" },
      params: { type: "object", additionalProperties: true, example: { query: "lofi" } },
    },
  },
} as const;
