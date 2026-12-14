import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { RouteRateLimit } from "../accounts/plans.js";
import { ApiError } from "../errors.js";
import { type CacheStatus, type ScrapeService, wantsFresh } from "../scrape.js";
import { type Detected, detect } from "../unified/detect.js";
import {
  ALL_PLATFORMS,
  CALLS,
  type Operation,
  normalize,
  platformFromName,
  supports,
} from "../unified/operations.js";
import { unifiedSchemas } from "../unified/schemas.js";
import type { PlatformId } from "../unified/types.js";

export interface UnifiedRoutesOptions {
  scrape: ScrapeService;
  rateLimit: RouteRateLimit;
}

type Query = Record<string, string | undefined>;

interface RouteDef {
  url: string;
  op: Operation;
  /** The query param holding the target (user, id or q). */
  input: "user" | "id" | "q";
  /** Whether ?url= can stand in for platform + input, and which kind of link it must be. */
  link?: Detected["type"];
  /** Whether platform= may list several platforms (or "all"). */
  multi: boolean;
}

const ROUTES: RouteDef[] = [
  { url: "/profiles", op: "profile", input: "user", link: "profile", multi: true },
  { url: "/posts", op: "post", input: "id", link: "post", multi: false },
  { url: "/users/posts", op: "userPosts", input: "user", link: "profile", multi: true },
  { url: "/posts/comments", op: "comments", input: "id", link: "post", multi: false },
  { url: "/search", op: "search", input: "q", multi: true },
];

/**
 * Cross-platform routes: the same request and response shape for every
 * platform. Raw scraper answers come from the shared cache, then get
 * converted by src/unified/normalize/*.
 */
export async function unifiedRoutes(app: FastifyInstance, opts: UnifiedRoutesOptions) {
  for (const name of Object.keys(unifiedSchemas)) app.addSchema(unifiedSchemas[name as keyof typeof unifiedSchemas]);
  app.setValidatorCompiler(() => () => true);
  const config = { rateLimit: opts.rateLimit };

  for (const def of ROUTES) {
    app.get(def.url, { schema: docsFor(def), config }, (req, reply) => handle(def, req, reply, opts.scrape));
  }

  app.get(
    "/resolve",
    {
      config,
      schema: {
        tags: ["Unified"],
        summary: "Identify any link",
        description:
          "Works out the platform and what a link points at (profile or post), and gives the unified " +
          "endpoints to fetch it. No scraping happens; it is instant.",
        querystring: {
          type: "object",
          required: ["url"],
          properties: { url: { type: "string", description: "Any TikTok, YouTube, X, Instagram or Threads link" } },
        },
      },
    },
    async (req, reply) => {
      const url = str((req.query as Query).url);
      if (!url) throw new ApiError("bad_request", "Missing required parameter: url");
      const found = detect(url);
      if (!found) throw new ApiError("not_supported", "Not a link to a supported platform (TikTok, YouTube, X, Instagram, Threads)");
      const enc = encodeURIComponent(url);
      const links =
        found.type === "profile"
          ? { profile: `/v1/profiles?url=${enc}`, posts: `/v1/users/posts?url=${enc}` }
          : { post: `/v1/posts?url=${enc}`, comments: `/v1/posts/comments?url=${enc}` };
      return reply.send({ ...found, links });
    },
  );
}

async function handle(def: RouteDef, req: FastifyRequest, reply: FastifyReply, scrape: ScrapeService) {
  const q = req.query as Query;
  const includeRaw = /^(1|true|yes)$/i.test(q.include_raw ?? "");
  const bypassCache = wantsFresh(req.headers);
  const cursor = str(q.cursor);

  const targets = resolveTargets(def, q);
  if (cursor && targets.length > 1) {
    throw new ApiError("bad_request", "cursor works with a single platform: pass platform= with one value");
  }

  const run = async (platform: PlatformId, value: string) => {
    const call = CALLS[def.op][platform]!;
    const params: Query = { ...call.extra, [call.param]: value };
    if (cursor && call.cursor) params.cursor = cursor;
    const { data, cache } = await scrape.getJson(platform, call.path, params, { bypassCache });
    const out = normalize(def.op, platform, data) as unknown as Record<string, unknown>;
    if (includeRaw) out.raw = data;
    return { out, cache };
  };

  reply.header("content-type", "application/json; charset=utf-8");

  if (targets.length === 1) {
    const [{ platform, value }] = targets as [Target];
    const { out, cache } = await run(platform, value);
    reply.header("x-platform", platform).header("x-cache", cache);
    return reply.send(JSON.stringify(out));
  }

  // Several platforms: each answers on its own; one failing doesn't fail the rest.
  const settled = await Promise.allSettled(targets.map((t) => run(t.platform, t.value)));
  const caches: CacheStatus[] = [];
  const results = settled.map((r, i) => {
    const platform = targets[i]!.platform;
    if (r.status === "fulfilled") {
      caches.push(r.value.cache);
      return { platform, ok: true, data: r.value.out };
    }
    const err = r.reason instanceof ApiError ? r.reason : new ApiError("internal_error", "Unexpected failure", platform);
    if (!(r.reason instanceof ApiError)) req.log.error({ err: r.reason, platform }, "unified fan-out failure");
    return { platform, ok: false, error: { code: err.code, message: err.message } };
  });
  reply.header("x-platform", targets.map((t) => t.platform).join(","));
  reply.header("x-cache", caches.length && caches.every((c) => c === "HIT") ? "HIT" : "MISS");
  return reply.send(JSON.stringify({ results }));
}

interface Target {
  platform: PlatformId;
  value: string;
}

/** platform + user/id/q, or url=, into the list of (platform, value) to scrape. */
function resolveTargets(def: RouteDef, q: Query): Target[] {
  const url = str(q.url);
  const value = str(q[def.input]);
  const platformParam = str(q.platform);

  if (url && def.link) {
    const found = detect(url);
    if (!found) throw new ApiError("not_supported", "Not a link to a supported platform (TikTok, YouTube, X, Instagram, Threads)");
    if (platformParam && platformFromName(platformParam) !== found.platform) {
      throw new ApiError("bad_request", `The link is a ${found.platform} link but platform=${platformParam}`);
    }
    let ref: string | null = null;
    if (found.type === def.link) ref = url; // scrapers accept full links
    else if (def.link === "profile" && found.username) ref = found.username; // post link -> its author
    if (!ref) throw new ApiError("bad_request", `That link points at a ${found.type}, this endpoint needs a ${def.link} link`);
    assertSupported(def.op, found.platform);
    return [{ platform: found.platform, value: ref }];
  }

  if (!value) {
    const hint = def.link ? ` (or url=)` : "";
    throw new ApiError("bad_request", `Missing required parameter: ${def.input}${hint}`);
  }
  if (!platformParam) {
    throw new ApiError("bad_request", `Missing required parameter: platform (${ALL_PLATFORMS.join(", ")}${def.multi ? ", a comma list, or all" : ""})`);
  }

  let platforms: PlatformId[];
  if (platformParam.toLowerCase() === "all") {
    if (!def.multi) throw new ApiError("bad_request", "platform=all is not available here: ids belong to one platform");
    platforms = ALL_PLATFORMS.filter((p) => supports(def.op, p));
  } else {
    const names = platformParam.split(",").map((s) => s.trim()).filter(Boolean);
    if (names.length > 1 && !def.multi) {
      throw new ApiError("bad_request", "This endpoint takes one platform: ids belong to one platform");
    }
    platforms = [...new Set(names.map((n) => {
      const p = platformFromName(n);
      if (!p) throw new ApiError("bad_request", `Unknown platform "${n}". Use: ${ALL_PLATFORMS.join(", ")} (or x)`);
      return p;
    }))];
    // With an explicit single platform, say so clearly; in a list, skip unsupported ones.
    if (platforms.length === 1) assertSupported(def.op, platforms[0]!);
    else platforms = platforms.filter((p) => supports(def.op, p));
  }
  return platforms.map((platform) => ({ platform, value }));
}

function assertSupported(op: Operation, platform: PlatformId) {
  if (!supports(op, platform)) {
    const what = op === "search" ? "Post search" : op;
    throw new ApiError("not_supported", `${what} is not available for ${platform}`, platform);
  }
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

// ---- OpenAPI docs ---------------------------------------------------------------------

const DOCS: Record<Operation, { summary: string; description: string; item: string; page: boolean }> = {
  profile: {
    summary: "Get a profile",
    description: "A user or channel as a Profile, from any platform. Pass platform + user, or url= with a profile link.",
    item: "Profile",
    page: false,
  },
  post: {
    summary: "Get a post",
    description: "A video, tweet, post, reel or thread as a Post. Pass platform + id (an id or a link), or url=.",
    item: "Post",
    page: false,
  },
  userPosts: {
    summary: "List a user's posts",
    description: "A user's latest posts as a page of Posts. X gives logged-out visitors the latest posts only (no cursor).",
    item: "PostPage",
    page: true,
  },
  comments: {
    summary: "List a post's comments",
    description: "Comments (or replies, on X and Threads) as a page of Comments.",
    item: "CommentPage",
    page: true,
  },
  search: {
    summary: "Search posts",
    description: "Posts matching a keyword, as a page of Posts. Not available for X.",
    item: "PostPage",
    page: true,
  },
};

function docsFor(def: RouteDef) {
  const d = DOCS[def.op];
  const platformDesc = def.multi
    ? "tiktok, youtube, x, instagram, threads — or several, comma-separated, or all. With several, the answer is {results: [...]}."
    : "tiktok, youtube, x, instagram or threads";
  const inputDesc = {
    user: "Username, handle or profile link",
    id: "Post id, shortcode or post link",
    q: "Search keywords",
  }[def.input];

  const properties: Record<string, object> = {
    platform: { type: "string", description: platformDesc },
    [def.input]: { type: "string", description: inputDesc },
    ...(def.link ? { url: { type: "string", description: "A link instead of platform + " + def.input } } : {}),
    ...(d.page ? { cursor: { type: "string", description: "next_cursor from the previous page" } } : {}),
    include_raw: { type: "boolean", description: "Add the scraper's original answer as raw" },
  };

  return {
    tags: ["Unified"],
    summary: d.summary,
    description: d.description,
    operationId: `unified_${def.op}`,
    querystring: { type: "object", properties },
    response: {
      200: {
        description: def.multi ? `A ${d.item}, or {results} when several platforms are asked` : `A ${d.item}`,
        ...(def.multi
          ? { anyOf: [{ $ref: `${d.item}#` }, { $ref: "MultiResult#" }] }
          : { $ref: `${d.item}#` }),
      },
      "4xx": { $ref: "Error#" },
      "5xx": { $ref: "Error#" },
    },
  };
}
