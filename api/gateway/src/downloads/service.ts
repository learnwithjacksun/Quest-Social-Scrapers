import { once } from "node:events";
import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from "fastify";
import { ZipArchive } from "archiver";
import type { AccountsService } from "../accounts/service.js";
import type { DownloadsConfig } from "../config.js";
import { ApiError } from "../errors.js";
import type { ScrapeService } from "../scrape.js";
import { detect } from "../unified/detect.js";
import { ALL_PLATFORMS, platformFromName } from "../unified/operations.js";
import type { PlatformId } from "../unified/types.js";
import { cacheTtlFor } from "../platforms.js";
import { extract, MEDIA_CALLS, MEDIA_HOSTS, youtubeError, youtubePage, ytdlpStreams } from "./platforms.js";
import { countCookies } from "./cookies.js";
import { ByteCounter, Fetcher, type Opened, SourceFailed } from "./stream.js";
import type { DownloadTicket, DownloadTokens } from "./tokens.js";
import type { Command } from "./tools.js";
import type { MediaItem, Quality, Resolved, Source, Tools } from "./types.js";

export interface DownloadTools {
  ffmpeg: Command | null;
  ytdlp: Command | null;
}

/** platform + post reference from ?url= or ?platform=&id= */
export function postTarget(q: Record<string, unknown>): { platform: PlatformId; ref: string } {
  const url = typeof q.url === "string" ? q.url.trim() : "";
  const id = typeof q.id === "string" ? q.id.trim() : "";
  const name = typeof q.platform === "string" ? q.platform.trim() : "";
  if (url) {
    const found = detect(url);
    if (!found) throw new ApiError("not_supported", "Not a link to a supported platform (TikTok, YouTube, X, Instagram, Threads)");
    if (found.type !== "post") throw new ApiError("bad_request", "That's a profile link: give the link of a post or video");
    return { platform: found.platform, ref: url };
  }
  if (!id || !name) throw new ApiError("bad_request", "Give url= (a post link), or platform= and id=");
  const platform = platformFromName(name);
  if (!platform) throw new ApiError("bad_request", `Unknown platform "${name}". Use: ${ALL_PLATFORMS.join(", ")} (or x)`);
  return { platform, ref: id };
}

const safe = (s: string) => s.replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "media";

/**
 * Downloads: list a post's media (/v1/media), then stream any item, its
 * audio, or a ZIP of everything (/v1/download). Files go through the server
 * because many platform links only work from the IP / session that found them.
 */
export class DownloadService {
  private readonly active = new Map<string, number>();
  /** ffmpeg / yt-dlp detection runs in the background; the first download waits for it. */
  private readonly ready: Promise<{ tools: Tools; fetcher: Fetcher }>;

  constructor(
    private readonly scrape: ScrapeService,
    private readonly cfg: DownloadsConfig,
    tools: DownloadTools | Promise<DownloadTools>,
    readonly tokens: DownloadTokens,
    private readonly accounts: AccountsService | undefined,
    private readonly log: FastifyBaseLogger,
  ) {
    this.ready = Promise.resolve(tools).then((t) => ({
      tools: { ffmpeg: !!t.ffmpeg, ytdlp: !!t.ytdlp },
      fetcher: new Fetcher({
        maxBytes: cfg.maxBytes,
        timeoutMs: cfg.timeoutMs,
        ffmpeg: t.ffmpeg,
        ytdlp: t.ytdlp,
        maxYtdlp: cfg.maxYtdlp,
        proxies: { youtube: cfg.youtubeProxy },
        cookies: { youtube: cfg.youtubeCookies },
      }),
    }));
    if (cfg.youtubeCookies) {
      log.info({ cookies: countCookies(cfg.youtubeCookies) }, "YouTube: signing in with the cookies of YOUTUBE_COOKIES; yt-dlp lists the qualities");
    }
  }

  /** Which helper programs this server has. */
  async tools(): Promise<Tools> {
    return (await this.ready).tools;
  }

  async resolve(platform: PlatformId, ref: string, fresh = false): Promise<Resolved> {
    const resolved = extract(platform, await this.mediaData(platform, ref, fresh), await this.tools());
    if (!resolved.items.length && !resolved.audio) throw new ApiError("not_found", "This post has no downloadable media", platform);
    return resolved;
  }

  /** What the platform's extractor reads: the scraper's answer, or (YouTube with cookies set) yt-dlp's. */
  private async mediaData(platform: PlatformId, ref: string, fresh: boolean): Promise<unknown> {
    if (platform === "youtube" && this.cfg.youtubeCookies) return this.youtubeData(ref, fresh);
    const call = MEDIA_CALLS[platform];
    return (await this.scrape.getJson(platform, call.path, { [call.param]: ref }, { bypassCache: fresh })).data;
  }

  /**
   * Lists a video's formats with yt-dlp, signed in with the configured cookies. The YouTube
   * scraper can't: it has no cookies, so a bot-checked server gets nothing from it. The list is
   * only qualities (yt-dlp looks the video up again to download), so it is cached at least as
   * long as the signed links live: a link used late then doesn't repeat the look-up, which takes
   * seconds through a proxy and is one more request made with the account.
   */
  private async youtubeData(ref: string, fresh: boolean): Promise<unknown> {
    const page = youtubePage(ref);
    const { fetcher } = await this.ready;
    const { body } = await this.scrape.cached(
      `youtube/ytdlp?video=${page}`,
      Math.max(cacheTtlFor("/videos/streams"), this.cfg.linkTtlMin * 60),
      async () => {
        try {
          return JSON.stringify(ytdlpStreams(await fetcher.info(page, "youtube")));
        } catch (err) {
          throw youtubeError(err);
        }
      },
      { bypassCache: fresh },
    );
    return JSON.parse(body);
  }

  /** The public answer of /v1/media: every item and quality with a signed link. */
  manifest(owner: string, platform: PlatformId, ref: string, r: Resolved) {
    const link = (item: DownloadTicket["item"], quality: string | null, format: string | null) =>
      `/v1/download/${this.tokens.sign({ owner, platform, ref, item, quality, format }).token}`;
    const linksExpire = new Date(Date.now() + this.tokens.ttlSeconds * 1000).toISOString();
    return {
      platform,
      post: r.post,
      links_expire_at: linksExpire,
      platform_links_expire_at: r.expires_at,
      items: r.items.map((it) => ({
        index: it.index,
        kind: it.kind,
        width: it.width,
        height: it.height,
        duration_seconds: it.duration_seconds,
        thumbnail: it.thumbnail,
        default_quality: it.default_quality,
        download_url: link(it.index, null, null),
        qualities: it.qualities.map((q) => ({
          id: q.id,
          label: q.label,
          width: q.width,
          height: q.height,
          size_bytes: q.size_bytes,
          merged: q.merged,
          download_url: link(it.index, q.id, null),
        })),
      })),
      audio: r.audio
        ? {
            default_format: r.audio.default_format,
            size_bytes: r.audio.size_bytes,
            formats: Object.keys(r.audio.formats).map((format) => ({ format, download_url: link("audio", null, format) })),
          }
        : null,
      zip_url: r.items.length > 1 ? link("all", null, null) : null,
    };
  }

  /** Streams what the ticket asks for. Counts usage when the stream ends. */
  async serve(req: FastifyRequest, reply: FastifyReply, t: DownloadTicket) {
    const platform = platformFromName(t.platform);
    if (!platform) throw new ApiError("bad_request", `Unknown platform ${t.platform}`);
    const running = this.active.get(t.owner) ?? 0;
    if (running >= this.cfg.maxConcurrent) {
      throw new ApiError("rate_limited", `${running} downloads are already running for this key (max ${this.cfg.maxConcurrent} at once). Wait for one to finish.`);
    }
    this.active.set(t.owner, running + 1);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      const n = (this.active.get(t.owner) ?? 1) - 1;
      if (n > 0) this.active.set(t.owner, n);
      else this.active.delete(t.owner);
    };

    // the caller giving up (closed tab) stops a download still being prepared
    const gone = new AbortController();
    reply.raw.once("close", () => {
      if (!reply.raw.writableEnded) gone.abort();
    });

    try {
      let resolved = await this.resolve(platform, t.ref);
      const allowed = [...MEDIA_HOSTS[platform], ...this.cfg.extraAllowedHosts];
      const base = `${platform}-${safe(resolved.post.id || "post")}`;

      if (t.item === "all") {
        return await this.zip(reply, resolved, allowed, base, t, release);
      }

      // pick the sources (re-resolving once if the stored links expired)
      const pick = (r: Resolved) => this.pick(r, t);
      let { sources, name, sizeHint } = pick(resolved);
      if (sizeHint !== null && sizeHint > this.cfg.maxBytes) {
        throw new ApiError("too_large", `That file is about ${Math.round(sizeHint / 1024 ** 2)} MB, over this server's ${Math.round(this.cfg.maxBytes / 1024 ** 2)} MB limit. Pick a lower quality.`);
      }
      const range = typeof req.headers.range === "string" ? req.headers.range : undefined;
      let opened: Opened;
      try {
        opened = await this.openFirst(sources, allowed, range, gone.signal);
      } catch (err) {
        if (!(err instanceof SourceFailed && err.expired)) throw err;
        resolved = await this.resolve(platform, t.ref, true);
        ({ sources, name } = pick(resolved));
        opened = await this.openFirst(sources, allowed, range, gone.signal);
      }

      const filename = `${base}${name}.${opened.ext}`;
      reply
        .status(opened.status)
        .header("content-type", opened.contentType)
        .header("content-disposition", disposition(filename))
        .header("cache-control", "no-store")
        .header("x-platform", platform);
      if (opened.length !== null) reply.header("content-length", opened.length);
      if (opened.contentRange) reply.header("content-range", opened.contentRange);
      if (opened.ranges) reply.header("accept-ranges", "bytes");
      return reply.send(this.counted(opened.stream, t.owner, platform, release));
    } catch (err) {
      release();
      throw err;
    }
  }

  /** The sources for one item / quality, or the audio track. */
  private pick(r: Resolved, t: DownloadTicket): { sources: Source[]; name: string; sizeHint: number | null } {
    if (t.item === "audio") {
      if (!r.audio) throw new ApiError("not_supported", "This post has no separate audio track", r.platform);
      const format = t.format ?? r.audio.default_format;
      const sources = r.audio.formats[format];
      if (!sources) throw new ApiError("bad_request", `format must be one of: ${Object.keys(r.audio.formats).join(", ")}`, r.platform);
      return { sources, name: "-audio", sizeHint: r.audio.size_bytes };
    }
    const item = r.items.find((i) => i.index === t.item) ?? (typeof t.item === "number" ? undefined : r.items[0]);
    if (!item) throw new ApiError("bad_request", `No item ${t.item}: this post has ${r.items.length} (0 to ${r.items.length - 1})`, r.platform);
    const q = this.quality(item, t.quality, r.platform);
    const several = r.items.length > 1 ? `-${item.index + 1}` : "";
    return { sources: q.sources, name: `${several}${q.id === "original" ? "" : `-${q.id}`}`, sizeHint: q.size_bytes };
  }

  private quality(item: MediaItem, wanted: string | null, platform: PlatformId): Quality {
    if (!wanted || wanted === "best") return item.qualities.find((q) => q.id === item.default_quality) ?? item.qualities[0]!;
    if (wanted === "smallest") return item.qualities[item.qualities.length - 1]!;
    const q = item.qualities.find((x) => x.id === wanted);
    if (!q) throw new ApiError("bad_request", `quality must be one of: ${item.qualities.map((x) => x.id).join(", ")} (or best, smallest)`, platform);
    return q;
  }

  /** Tries each source in turn; the first that delivers wins. */
  private async openFirst(sources: Source[], allowed: string[], range: string | undefined, signal?: AbortSignal): Promise<Opened> {
    const { fetcher } = await this.ready;
    let last: unknown;
    let expired = false;
    for (const s of sources) {
      try {
        // ranges only make sense for plain files
        return await fetcher.open(s, allowed, s.kind === "direct" ? range : undefined, signal);
      } catch (err) {
        if (err instanceof ApiError && (err.code === "too_large" || err.code === "rate_limited")) throw err;
        if (err instanceof SourceFailed && err.expired) expired = true;
        this.log.info({ source: s.kind, err: (err as Error).message }, "download source failed, trying the next");
        last = err;
      }
    }
    if (expired) throw new SourceFailed((last as Error)?.message ?? "The links expired", true);
    throw last instanceof ApiError ? last : new ApiError("upstream_error", "No source could deliver this file");
  }

  /** A ZIP of every item at its default quality, built while it is sent. */
  private async zip(reply: FastifyReply, r: Resolved, allowed: string[], base: string, t: DownloadTicket, release: () => void) {
    const archive = new ZipArchive({ store: true }); // media is already compressed
    const platform = r.platform;
    reply
      .header("content-type", "application/zip")
      .header("content-disposition", disposition(`${base}.zip`))
      .header("cache-control", "no-store")
      .header("x-platform", platform);
    const out = this.counted(archive, t.owner, platform, release);
    void (async () => {
      for (const item of r.items) {
        const q = item.qualities.find((x) => x.id === item.default_quality) ?? item.qualities[0]!;
        const n = String(item.index + 1).padStart(2, "0");
        try {
          const opened = await this.openFirst(q.sources, allowed, undefined);
          archive.append(opened.stream, { name: `${base}-${n}.${opened.ext}` });
          await once(archive, "entry");
        } catch (err) {
          archive.append(`Item ${item.index + 1} could not be downloaded: ${(err as Error).message}\n`, { name: `${base}-${n}-FAILED.txt` });
          await once(archive, "entry");
        }
      }
      await archive.finalize();
    })().catch((err) => archive.destroy(err));
    return reply.send(out);
  }

  /** Counts bytes (with the size cap) and records usage once the stream is over. */
  private counted(stream: NodeJS.ReadableStream & { destroy(err?: Error): void }, owner: string, platform: string, release: () => void) {
    const counter = new ByteCounter(this.cfg.maxBytes);
    let failed = false;
    stream.on("error", (err: Error) => {
      failed = true;
      counter.destroy(err);
    });
    counter.on("error", () => {
      failed = true;
      stream.destroy();
    });
    counter.on("close", () => {
      stream.destroy(); // client gone: stop ffmpeg / yt-dlp / the upstream fetch
      release();
      if (this.accounts && owner.includes("@")) this.accounts.usage.recordDownload(owner, platform, counter.bytes, failed);
    });
    stream.pipe(counter);
    return counter;
  }
}

/** attachment; with an ASCII fallback and the exact UTF-8 name. */
function disposition(filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
