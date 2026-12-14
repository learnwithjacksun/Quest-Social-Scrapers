import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { RouteRateLimit } from "../accounts/plans.js";
import { ApiError } from "../errors.js";
import type { EndpointSpec, Platform } from "../platforms.js";
import { type ScrapeService, wantsFresh } from "../scrape.js";

/** Query params the gateway consumes itself and never forwards to a scraper. */
const GATEWAY_PARAMS = ["api_key"];

export interface ScraperRoutesOptions {
  platforms: Platform[];
  scrape: ScrapeService;
  rateLimit: RouteRateLimit | false;
}

/**
 * Registers GET /v1/{platform}{path} for every endpoint of every scraper
 * (plus /v1/{alias}{path} for aliases such as /v1/x, hidden from the docs).
 * Bodies are passed through untouched; only errors are rewritten.
 */
export async function scraperRoutes(app: FastifyInstance, opts: ScraperRoutesOptions) {
  // The query schemas exist for the OpenAPI docs. The scrapers validate the
  // values themselves (and give precise messages), so the gateway only checks
  // that required params are present.
  app.setValidatorCompiler(() => () => true);

  for (const platform of opts.platforms) {
    if (!opts.scrape.has(platform.id)) continue;

    for (const endpoint of platform.endpoints) {
      const handler = makeHandler(platform, endpoint, opts.scrape);
      const prefixes = [platform.id, ...platform.aliases];
      prefixes.forEach((prefix, i) => {
        app.get(`/${prefix}${endpoint.path}`, {
          schema: routeSchema(platform, endpoint, i > 0),
          config: opts.rateLimit ? { rateLimit: opts.rateLimit } : {},
          handler,
        });
      });
    }
  }
}

function makeHandler(platform: Platform, endpoint: EndpointSpec, scrape: ScrapeService) {
  const required = endpoint.params.filter((p) => p.required).map((p) => p.name);

  return async function handle(req: FastifyRequest, reply: FastifyReply) {
    const query = forwardedQuery(req.url);

    const missing = required.filter((name) => !query.get(name)?.trim());
    if (missing.length) {
      throw new ApiError(
        "bad_request",
        `Missing required parameter${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}`,
        platform.id,
        Object.fromEntries(missing.map((m) => [m, ["Missing data for required field."]])),
      );
    }

    const result = await scrape.get(platform.id, endpoint.path, query, { bypassCache: wantsFresh(req.headers) });
    reply.header("content-type", "application/json; charset=utf-8");
    reply.header("x-platform", platform.id);
    reply.header("x-cache", result.cache);
    return reply.send(result.body);
  };
}

/** The raw query string minus the gateway's own params, order and repeats kept. */
function forwardedQuery(url: string): URLSearchParams {
  const at = url.indexOf("?");
  const query = new URLSearchParams(at >= 0 ? url.slice(at + 1) : "");
  for (const p of GATEWAY_PARAMS) query.delete(p);
  return query;
}

function routeSchema(platform: Platform, endpoint: EndpointSpec, hidden: boolean) {
  const properties: Record<string, object> = {};
  for (const p of endpoint.params) {
    properties[p.name] = {
      type: p.type,
      ...(p.description || p.format
        ? { description: [p.description, p.format].filter(Boolean).join(" — ") }
        : {}),
      ...(p.enum ? { enum: p.enum } : {}),
      ...(p.default !== undefined ? { default: p.default } : {}),
      ...(p.minimum !== undefined ? { minimum: p.minimum } : {}),
      ...(p.maximum !== undefined ? { maximum: p.maximum } : {}),
    };
  }
  return {
    hide: hidden,
    tags: [platform.label],
    summary: endpoint.title,
    description: endpoint.description,
    operationId: `${platform.id}_${endpoint.path.replace(/^\//, "").replace(/[/-]/g, "_")}`,
    querystring: {
      type: "object",
      properties,
      required: endpoint.params.filter((p) => p.required).map((p) => p.name),
    },
    response: {
      200: {
        description: `JSON from the ${platform.label} scraper, passed through unchanged`,
        type: "object",
        additionalProperties: true,
      },
      "4xx": { $ref: "Error#" },
      "5xx": { $ref: "Error#" },
    },
  };
}
