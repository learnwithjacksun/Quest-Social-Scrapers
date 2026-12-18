import { createReadStream } from "node:fs";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform, type TransformCallback } from "node:stream";
import { ApiError } from "../errors.js";
import { type Command, run, runCapture, runToStream } from "./tools.js";
import type { Source, Via } from "./types.js";

export interface Opened {
  stream: Readable;
  status: 200 | 206;
  contentType: string;
  length: number | null;
  contentRange: string | null;
  ext: string;
  /** Can be resumed with Range (direct files only). */
  ranges: boolean;
}

/** A failure worth trying the next source for (wrong type, refused, expired). */
export class SourceFailed extends ApiError {
  constructor(message: string, readonly expired = false) {
    super("upstream_error", message);
  }
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const EXT: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/gif": "gif",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/webm": "weba",
  "audio/aac": "aac",
};

function extFrom(contentType: string, url: string, given?: string): string {
  if (given) return given;
  const byType = EXT[contentType];
  if (byType) return byType;
  const byPath = new URL(url).pathname.match(/\.(mp4|webm|jpe?g|png|webp|heic|gif|mp3|m4a)$/i)?.[1]?.toLowerCase();
  return byPath === "jpeg" ? "jpg" : (byPath ?? "bin");
}

const TYPE_OK: Record<NonNullable<Extract<Source, { kind: "direct" }>["expect"]>, RegExp> = {
  video: /^(video\/|application\/octet-stream|binary\/octet-stream)/,
  image: /^(image\/|application\/octet-stream|binary\/octet-stream)/,
  audio: /^(audio\/|video\/mp4|application\/octet-stream|binary\/octet-stream)/,
};

export interface FetcherOptions {
  maxBytes: number;
  timeoutMs: number;
  ffmpeg: Command | null;
  ytdlp: Command | null;
  /** yt-dlp processes allowed at the same time, over all callers. */
  maxYtdlp: number;
  proxies?: { [P in Via]?: string };
  /** The text of a cookies.txt per platform, handed to yt-dlp (a signed-in session gets past YouTube's bot check). */
  cookies?: { [P in Via]?: string };
}

/** Describing one page with yt-dlp (`-J`) takes a few seconds, not minutes. */
const INFO_TIMEOUT_MS = 90_000;

const CONTENT_TYPE: Record<string, string> = { mp4: "video/mp4", webm: "video/webm", m4a: "audio/mp4", mp3: "audio/mpeg" };

/** Opens a download source: fetches allowed hosts only, or runs yt-dlp. */
export class Fetcher {
  private ytdlpRunning = 0;

  constructor(private readonly opts: FetcherOptions) {}

  async open(source: Source, allowed: string[], range: string | undefined, signal?: AbortSignal): Promise<Opened> {
    const opened = source.kind === "direct" ? await this.direct(source, allowed, range) : await this.ytdlp(source, signal);
    // A stream that fails mid-file emits "error"; with nobody listening yet, that would
    // take down the whole server. Later listeners still receive it.
    opened.stream.on("error", () => {});
    return opened;
  }

  /**
   * What yt-dlp can download from a page (`yt-dlp -J`), as parsed JSON. Runs through the
   * platform's proxy and cookies, and counts against the same limit as downloads.
   */
  async info(page: string, via: Via): Promise<unknown> {
    const tool = this.opts.ytdlp;
    if (!tool) throw new ApiError("not_supported", "yt-dlp is not installed on the server");
    const release = this.acquire();
    let dir: string | undefined;
    try {
      dir = await mkdtemp(join(tmpdir(), "scraper-dl-"));
      const stdout = await runCapture(tool, [...this.baseArgs(via), ...(await this.cookieArgs(dir, via)), "-J", "--", page], "yt-dlp", INFO_TIMEOUT_MS);
      try {
        return JSON.parse(stdout);
      } catch {
        throw new ApiError("upstream_error", "yt-dlp's answer couldn't be read");
      }
    } finally {
      if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
      release();
    }
  }

  /** Takes one of the maxYtdlp places; the function it returns gives it back (once). */
  private acquire(): () => void {
    if (this.ytdlpRunning >= this.opts.maxYtdlp) {
      throw new ApiError("rate_limited", "The server is busy preparing other downloads. Try again in a minute.");
    }
    this.ytdlpRunning++;
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.ytdlpRunning--;
      }
    };
  }

  /** What every yt-dlp run starts with. */
  private baseArgs(via: Via | undefined): string[] {
    const proxy = via ? this.opts.proxies?.[via] : undefined;
    return [
      ...(proxy ? ["--proxy", proxy] : []),
      "--ignore-config", "--no-playlist", "--no-progress", "--quiet", "--no-warnings",
      "--js-runtimes", `node:${process.execPath}`, // YouTube needs a JavaScript runtime
      ...(this.opts.ffmpeg && this.opts.ffmpeg.cmd !== "ffmpeg" ? ["--ffmpeg-location", this.opts.ffmpeg.cmd] : []),
    ];
  }

  /**
   * `--cookies <file>` for a run: a private copy of the platform's cookies in `dir` (the run's
   * own work directory, removed with it). yt-dlp rewrites the cookie file it is given, so
   * runs at the same time must not share one.
   */
  private async cookieArgs(dir: string, via: Via | undefined): Promise<string[]> {
    const text = via ? this.opts.cookies?.[via] : undefined;
    if (!text) return [];
    const file = join(dir, "cookies.txt");
    await writeFile(file, text, { mode: 0o600 });
    return ["--cookies", file];
  }

  private async ytdlp(source: Extract<Source, { kind: "ytdlp" }>, signal?: AbortSignal): Promise<Opened> {
    const tool = this.opts.ytdlp;
    if (!tool) throw new SourceFailed("yt-dlp is not installed on the server");
    const release = this.acquire();
    const args = [...this.baseArgs(source.via), ...source.args];
    const contentType = CONTENT_TYPE[source.ext] ?? "application/octet-stream";
    try {
      if (source.mode === "stdout") {
        const stream = await runToStream(tool, [...args, "-o", "-", "--", source.page], "yt-dlp", this.opts.timeoutMs);
        stream.on("close", release);
        return { stream, status: 200, contentType, length: null, contentRange: null, ext: source.ext, ranges: false };
      }

      // file mode: download (and merge) into a directory of its own, then stream the result
      const dir = await mkdtemp(join(tmpdir(), "scraper-dl-"));
      const remove = () => void rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
      try {
        await run(
          tool,
          [...args, ...(await this.cookieArgs(dir, source.via)), "--max-filesize", String(this.opts.maxBytes), "-o", join(dir, "out.%(ext)s"), "--", source.page],
          "yt-dlp",
          this.opts.timeoutMs,
          signal,
        );
        const name = (await readdir(dir)).find((f) => f === `out.${source.ext}`);
        if (!name) {
          // yt-dlp skips (and exits 0) when a file is over --max-filesize
          throw new ApiError("too_large", `That file is over this server's ${Math.round(this.opts.maxBytes / 1024 ** 2)} MB limit. Pick a lower quality.`);
        }
        const path = join(dir, name);
        const { size } = await stat(path);
        if (size > this.opts.maxBytes) {
          throw new ApiError("too_large", `The file is ${Math.round(size / 1024 ** 2)} MB, over this server's ${Math.round(this.opts.maxBytes / 1024 ** 2)} MB limit`);
        }
        const stream = createReadStream(path);
        stream.on("close", () => {
          remove();
          release();
        });
        return { stream, status: 200, contentType, length: size, contentRange: null, ext: source.ext, ranges: false };
      } catch (err) {
        remove();
        throw err;
      }
    } catch (err) {
      release();
      throw err;
    }
  }

  private async direct(source: Extract<Source, { kind: "direct" }>, allowed: string[], range: string | undefined): Promise<Opened> {
    let url = source.url;
    let res: Response | undefined;
    for (let hop = 0; hop < 6; hop++) {
      assertAllowed(url, allowed);
      try {
        res = await fetch(url, {
          headers: { "user-agent": UA, accept: "*/*", ...(range ? { range } : {}) },
          redirect: "manual", // every hop is checked against the allowlist
          signal: AbortSignal.timeout(30_000),
        });
      } catch (err) {
        throw new SourceFailed(`Couldn't reach the file: ${(err as Error).message}`);
      }
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        await res.body?.cancel();
        url = new URL(loc, url).href;
        continue;
      }
      break;
    }
    if (!res || (res.status >= 300 && res.status < 400)) throw new SourceFailed("Too many redirects");
    if (res.status === 403 || res.status === 404 || res.status === 410) {
      await res.body?.cancel();
      throw new SourceFailed(`The platform refused the file (HTTP ${res.status}); the link may have expired`, true);
    }
    if (res.status !== 200 && res.status !== 206) {
      await res.body?.cancel();
      throw new SourceFailed(`The file answered HTTP ${res.status}`);
    }
    const contentType = (res.headers.get("content-type") ?? "application/octet-stream").split(";")[0]!.trim().toLowerCase();
    if (source.expect && !TYPE_OK[source.expect].test(contentType)) {
      await res.body?.cancel();
      throw new SourceFailed(`Expected ${source.expect}, got ${contentType}`);
    }
    const lengthHeader = res.headers.get("content-length");
    const length = lengthHeader ? Number(lengthHeader) : null;
    if (length !== null && res.status === 200 && length > this.opts.maxBytes) {
      await res.body?.cancel();
      throw new ApiError("too_large", `The file is ${Math.round(length / 1024 ** 2)} MB, over this server's ${Math.round(this.opts.maxBytes / 1024 ** 2)} MB limit`);
    }
    if (!res.body) throw new SourceFailed("The file came back empty");
    return {
      stream: Readable.fromWeb(res.body as import("node:stream/web").ReadableStream),
      status: res.status as 200 | 206,
      contentType,
      length,
      contentRange: res.headers.get("content-range"),
      ext: extFrom(contentType, url, source.ext),
      ranges: res.headers.get("accept-ranges") === "bytes" || res.status === 206,
    };
  }
}

export function hostAllowed(url: string, allowed: string[]): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const host = u.hostname.toLowerCase();
  return allowed.some((h) => host === h || host.endsWith(`.${h}`));
}

function assertAllowed(url: string, allowed: string[]) {
  if (!hostAllowed(url, allowed)) {
    throw new SourceFailed(`Refused to download from ${safeHost(url)}: not one of this platform's media hosts`);
  }
}

const safeHost = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return "an invalid URL";
  }
};

/** Counts bytes and cuts the stream past the size limit. */
export class ByteCounter extends Transform {
  bytes = 0;
  constructor(private readonly max: number) {
    super();
  }
  override _transform(chunk: Buffer, _enc: BufferEncoding, cb: TransformCallback) {
    this.bytes += chunk.length;
    if (this.bytes > this.max) return cb(new ApiError("too_large", `Download stopped at this server's ${Math.round(this.max / 1024 ** 2)} MB limit`));
    cb(null, chunk);
  }
}
