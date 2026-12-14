import type { FastifyInstance } from "fastify";
import type { RouteRateLimit } from "../accounts/plans.js";
import { type DownloadService, postTarget } from "../downloads/service.js";
import type { DownloadTicket } from "../downloads/tokens.js";
import { ApiError } from "../errors.js";

const owner = (apiKeyName: string | undefined) => apiKeyName ?? "default";

const itemParam = (raw: unknown): DownloadTicket["item"] => {
  if (raw === undefined || raw === null || raw === "") return 0;
  const s = String(raw).trim().toLowerCase();
  if (s === "all" || s === "zip") return "all";
  if (s === "audio") return "audio";
  if (/^\d+$/.test(s)) return Number(s);
  throw new ApiError("bad_request", "item must be a number (0 = first), all (ZIP) or audio");
};

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

const targetQuery = {
  url: { type: "string", description: "A post / video link from any supported platform" },
  platform: { type: "string", description: "With id=, instead of url=" },
  id: { type: "string", description: "Post / video id (with platform=)" },
} as const;

/** Authenticated: list a post's media, or download with the API key (server-to-server). */
export async function downloadRoutes(app: FastifyInstance, opts: { downloads: DownloadService; rateLimit: RouteRateLimit }) {
  const { downloads } = opts;
  app.setValidatorCompiler(() => () => true);
  const config = { rateLimit: opts.rateLimit };

  app.get(
    "/media",
    {
      config,
      schema: {
        tags: ["Downloads"],
        summary: "List a post's downloadable media",
        description:
          "Every video, image and audio track of a post, with the qualities on offer and a signed download_url for each " +
          "(valid 30 minutes; works as a plain link, no API key needed). zip_url downloads everything at once.",
        querystring: { type: "object", properties: targetQuery },
      },
    },
    async (req, reply) => {
      const { platform, ref } = postTarget(req.query as Record<string, unknown>);
      const resolved = await downloads.resolve(platform, ref);
      reply.header("x-platform", platform);
      return downloads.manifest(owner(req.apiKeyName), platform, ref, resolved);
    },
  );

  app.get(
    "/download",
    {
      config,
      schema: {
        tags: ["Downloads"],
        summary: "Download with the API key",
        description:
          "Streams a file. item = 0, 1, … (default 0), all (ZIP of every item) or audio. quality = an id from /v1/media, " +
          "best (default) or smallest. format (audio) = m4a or mp3. For browser links, use the download_url from /v1/media instead.",
        querystring: {
          type: "object",
          properties: {
            ...targetQuery,
            item: { type: "string", default: "0" },
            quality: { type: "string" },
            format: { type: "string" },
          },
        },
      },
    },
    async (req, reply) => {
      const q = req.query as Record<string, unknown>;
      const { platform, ref } = postTarget(q);
      return downloads.serve(req, reply, {
        owner: owner(req.apiKeyName),
        platform,
        ref,
        item: itemParam(q.item),
        quality: str(q.quality),
        format: str(q.format),
      });
    },
  );
}

/** Public: the signed links from /v1/media. The token is the credential. */
export async function signedDownloadRoutes(app: FastifyInstance, opts: { downloads: DownloadService }) {
  app.get(
    "/:token",
    {
      config: { rateLimit: { max: 120, timeWindow: "1 minute" } }, // per IP
      schema: {
        tags: ["Downloads"],
        summary: "Download from a signed link",
        description: "The download_url / zip_url values from /v1/media. Valid 30 minutes. Supports Range for plain files.",
        security: [],
        params: { type: "object", properties: { token: { type: "string" } } },
      },
    },
    async (req, reply) => {
      const ticket = opts.downloads.tokens.verify((req.params as { token: string }).token);
      return opts.downloads.serve(req, reply, ticket);
    },
  );
}
