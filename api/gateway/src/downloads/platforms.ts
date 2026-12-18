import { ApiError } from "../errors.js";
import { detect } from "../unified/detect.js";
import { arr, num, obj, str } from "../unified/util.js";
import type { PlatformId } from "../unified/types.js";
import type { MediaItem, Quality, Resolved, Source, Tools } from "./types.js";

/**
 * Where each platform's media answer comes from, and how to read it.
 * The extractors are pure: scraper answer in, list of downloadable items out.
 */
export const MEDIA_CALLS: Record<PlatformId, { path: string; param: string }> = {
  tiktok: { path: "/videos/media", param: "video" },
  youtube: { path: "/videos/streams", param: "video" },
  instagram: { path: "/posts/media", param: "post" },
  threads: { path: "/posts/media", param: "post" },
  twitter: { path: "/tweets/details", param: "tweet" },
};

/** Hosts each platform's files may be fetched from (checked on every redirect too). */
export const MEDIA_HOSTS: Record<PlatformId, string[]> = {
  tiktok: ["tiktok.com", "tiktokcdn.com", "tiktokcdn-us.com", "tiktokcdn-eu.com", "tiktokv.com", "ibyteimg.com", "byteoversea.com"],
  youtube: ["googlevideo.com", "ytimg.com", "youtube.com"],
  instagram: ["cdninstagram.com", "fbcdn.net", "instagram.com"],
  threads: ["cdninstagram.com", "fbcdn.net", "threads.com", "threads.net"],
  twitter: ["twimg.com"],
};

export function extract(platform: PlatformId, data: unknown, tools: Tools): Resolved {
  switch (platform) {
    case "tiktok":
      return tiktok(data, tools);
    case "youtube":
      return youtube(data, tools);
    case "instagram":
      return instagram(data);
    case "threads":
      return threads(data);
    case "twitter":
      return twitter(data);
  }
}

// ---- helpers --------------------------------------------------------------------------------

const area = (w: number | null, h: number | null) => (w ?? 0) * (h ?? 0);

/** "1080p" from 1920x1080 (portrait or landscape): the shorter side, as video players label it. */
const pLabel = (w: number | null, h: number | null) => (w && h ? `${Math.min(w, h)}p` : h ? `${h}p` : "original");

/** Gives each quality a unique id: "720p", then "720p-h265" for a second 720p. */
function uniqueIds(qs: Quality[]): Quality[] {
  const seen = new Map<string, number>();
  for (const q of qs) {
    const n = seen.get(q.id) ?? 0;
    seen.set(q.id, n + 1);
    if (n > 0) q.id = `${q.id}-${n + 1}`;
  }
  return qs;
}

function imageItem(index: number, images: { link: string | null; width: number | null; height: number | null }[], thumb?: string | null): MediaItem | null {
  const sorted = images.filter((i) => i.link).sort((a, b) => area(b.width, b.height) - area(a.width, a.height));
  const best = sorted[0];
  if (!best) return null;
  return {
    index,
    kind: "image",
    width: best.width,
    height: best.height,
    duration_seconds: null,
    thumbnail: thumb ?? sorted[sorted.length - 1]?.link ?? best.link,
    qualities: [
      {
        id: "original",
        label: best.width && best.height ? `Original · ${best.width}×${best.height}` : "Original",
        width: best.width,
        height: best.height,
        size_bytes: null,
        merged: false,
        sources: sorted.slice(0, 2).map((i) => ({ kind: "direct", url: i.link!, expect: "image" }) as Source),
      },
    ],
    default_quality: "original",
  };
}

function videoItem(
  index: number,
  videos: { link: string | null; width: number | null; height: number | null; size?: number | null; type?: number | null }[],
  extra: { duration?: number | null; thumbnail?: string | null; fallback?: Source[]; width?: number | null; height?: number | null } = {},
): MediaItem | null {
  const rows = videos.filter((v) => v.link).sort((a, b) => area(b.width, b.height) - area(a.width, a.height));
  // Instagram / Threads versions without sizes: ranked by their type code (101 = highest)
  if (rows.length && rows.every((v) => !v.width && !v.height)) {
    const ranked = rows.sort((a, b) => (a.type ?? 999) - (b.type ?? 999));
    const names = ["high", "medium", "low"];
    const qualities = ranked.map((v, i) => ({
      id: names[i] ?? `v${i + 1}`,
      label: i === 0 && extra.width && extra.height ? `High · ${extra.width}×${extra.height}` : (names[i] ?? `Version ${i + 1}`).replace(/^\w/, (c) => c.toUpperCase()),
      width: i === 0 ? (extra.width ?? null) : null,
      height: i === 0 ? (extra.height ?? null) : null,
      size_bytes: v.size ?? null,
      merged: false,
      sources: [{ kind: "direct", url: v.link!, expect: "video" } as Source, ...(extra.fallback ?? [])],
    }));
    return {
      index,
      kind: "video",
      width: extra.width ?? null,
      height: extra.height ?? null,
      duration_seconds: extra.duration ?? null,
      thumbnail: extra.thumbnail ?? null,
      qualities,
      default_quality: qualities[0]!.id,
    };
  }
  // one quality per resolution (the largest file of each)
  const byRes = new Map<string, (typeof rows)[number]>();
  for (const v of rows) if (!byRes.has(`${v.width}x${v.height}`)) byRes.set(`${v.width}x${v.height}`, v);
  const qualities = uniqueIds(
    [...byRes.values()].map((v) => ({
      id: pLabel(v.width, v.height),
      label: [pLabel(v.width, v.height), v.width && v.height ? `${v.width}×${v.height}` : null].filter(Boolean).join(" · "),
      width: v.width,
      height: v.height,
      size_bytes: v.size ?? null,
      merged: false,
      sources: [{ kind: "direct", url: v.link!, expect: "video" } as Source, ...(extra.fallback ?? [])],
    })),
  );
  if (!qualities.length) return null;
  const best = qualities[0]!;
  return {
    index,
    kind: "video",
    width: best.width,
    height: best.height,
    duration_seconds: extra.duration ?? null,
    thumbnail: extra.thumbnail ?? null,
    qualities,
    default_quality: best.id,
  };
}

// ---- TikTok ----------------------------------------------------------------------------------

function tiktok(data: unknown, tools: Tools): Resolved {
  const d = obj(data);
  const v = obj(d.video);
  const author = obj(d.author);
  const items: MediaItem[] = [];
  const page = str(d.link);

  const images = arr(d.images);
  if (images.length) {
    images.forEach((img, i) => {
      const o = obj(img);
      const links = [str(o.link), ...arr<string>(o.links)].filter((x): x is string => !!x);
      const item = imageItem(i, [...new Set(links)].map((link) => ({ link, width: num(o.width), height: num(o.height) })));
      if (item) items.push(item);
    });
  } else if (d.video) {
    // The www.tiktok.com/aweme/v1/play link streams without cookies, but only to the video's
    // region; the CDN links need the scraper's session cookie. So: play link first, then yt-dlp.
    // -S picks the closest to that resolution and codec (H.264 unless an H.265 quality was asked for)
    const ytdlp = (res: number | null, codec: "h264" | "h265" = "h264"): Source[] =>
      tools.ytdlp && page
        ? [{ kind: "ytdlp", page, args: ["-f", "best[ext=mp4]/best", "-S", `${res ? `res:${res},` : ""}vcodec:${codec}`], ext: "mp4", mode: "stdout" }]
        : [];
    const qualities = uniqueIds(
      arr(v.qualities).map((q) => {
        const o = obj(q);
        const codec = str(o.codec) ?? "";
        const h264 = codec.startsWith("h264");
        const quality = str(o.quality) ?? pLabel(num(o.width), num(o.height));
        const play = arr<string>(o.play_links).find((l) => l.includes("www.tiktok.com/aweme")) ?? str(o.play_link);
        return {
          id: h264 ? quality : `${quality}-${codec.split("_")[0] || "hevc"}`,
          label: `${quality} · ${h264 ? "H.264" : "H.265"}${h264 ? "" : " (smaller; some players can't play it)"}`,
          width: num(o.width),
          height: num(o.height),
          size_bytes: num(o.size_bytes),
          merged: false,
          sources: [
            ...(play ? [{ kind: "direct", url: play, expect: "video" } as Source] : []),
            ...ytdlp(Math.min(num(o.width) ?? Infinity, num(o.height) ?? Infinity) || null, h264 ? "h264" : "h265"),
          ],
        } satisfies Quality;
      }),
    ).filter((q) => q.sources.length);
    if (!qualities.length && (str(v.play_link) || tools.ytdlp)) {
      qualities.push({
        id: str(v.quality) ?? "default",
        label: str(v.quality) ?? "Default",
        width: num(v.width),
        height: num(v.height),
        size_bytes: num(v.size_bytes),
        merged: false,
        sources: [...(str(v.play_link) ? [{ kind: "direct", url: str(v.play_link)!, expect: "video" } as Source] : []), ...ytdlp(null)],
      });
    }
    if (qualities.length) {
      // H.264 plays everywhere: the best H.264 is the default
      const def = qualities.find((q) => q.label.includes("H.264")) ?? qualities[0]!;
      items.push({
        index: 0,
        kind: "video",
        width: num(v.width),
        height: num(v.height),
        duration_seconds: num(v.duration_seconds),
        thumbnail: str(v.cover) ?? str(d.cover),
        qualities,
        default_quality: def.id,
      });
    }
  }

  const music = obj(d.music);
  const sound = str(music.play_link);
  return {
    platform: "tiktok",
    post: {
      id: str(d.id) ?? "",
      url: page,
      title: str(d.description),
      author: str(author.username),
      thumbnail: str(d.cover) ?? str(v.cover),
    },
    expires_at: null,
    items,
    audio: sound ? { formats: { mp3: [{ kind: "direct", url: sound, expect: "audio", ext: "mp3" }] }, default_format: "mp3", size_bytes: null } : null,
  };
}

// ---- YouTube ----------------------------------------------------------------------------------

// YouTube's own stream links serve only about the first minute without a proof-of-origin
// token, so the scraper's answer is used for the list of qualities and yt-dlp downloads.
// Where the scraper is bot-checked (data-center addresses) and YOUTUBE_COOKIES is set,
// yt-dlp lists the qualities as well: ytdlpStreams() puts its answer in the scraper's shape.

const VIDEO_ID = /^[\w-]{11}$/;

/**
 * The watch page of a video id or link. Anything else is refused: this address goes to
 * yt-dlp, which would fetch any URL it is given (an `id=` is not checked by detect()).
 */
export function youtubePage(ref: string): string {
  const found = VIDEO_ID.test(ref) ? ref : detect(ref);
  const id = typeof found === "string" ? found : found?.platform === "youtube" && found.type === "post" ? found.id : null;
  if (!id || !VIDEO_ID.test(id)) throw new ApiError("bad_request", "Give the link or the 11-character id of a YouTube video", "youtube");
  return `https://www.youtube.com/watch?v=${id}`;
}

/** yt-dlp's wording for a video that can't be played (gone, private, blocked in a country, age-gated, members-only, not live yet). */
// ("Service Unavailable", a network failure, is not one of them: it stays an upstream error)
const WONT_PLAY =
  /video (is )?(unavailable|not available|no longer available|private|has been removed)|private video|not made this video available|account.*terminated|confirm your age|members-only|join this channel|premieres in|live event will begin|requires payment/i;

/** Turns yt-dlp's failure on a YouTube page into the error callers should see. */
export function youtubeError(err: unknown): unknown {
  if (!(err instanceof ApiError) || err.code !== "upstream_error") return err;
  const reason = err.message.replace(/^yt-dlp failed: (ERROR: )?(\[youtube\] [\w-]+: )?/, "");
  if (/not a bot/i.test(reason)) {
    return new ApiError(
      "platform_blocked",
      "YouTube's bot check blocked this server. Put fresh cookies in YOUTUBE_COOKIES (a new cookies.txt export), or use another YOUTUBE_PROXY.",
      "youtube",
    );
  }
  if (WONT_PLAY.test(reason)) return new ApiError("not_supported", `YouTube won't play this video here (${reason})`, "youtube");
  return err;
}

/** yt-dlp's `-J` answer for a video in the shape of the YouTube scraper's /videos/streams, which youtube() reads. */
export function ytdlpStreams(info: unknown): unknown {
  const j = obj(info);
  const id = str(j.id) ?? "";
  const codecOf = (c: unknown) => (typeof c === "string" && c !== "none" ? c : null);
  const shape = (f: Record<string, any>, codec: string) => {
    const kbps = num(f.tbr) ?? num(f.abr);
    return {
      codecs: [codec],
      width: num(f.width),
      height: num(f.height),
      size_bytes: num(f.filesize) ?? num(f.filesize_approx),
      bitrate: kbps === null ? null : Math.round(kbps * 1000),
    };
  };
  const muxed: unknown[] = [];
  const videoOnly: unknown[] = [];
  const audioOnly: unknown[] = [];
  for (const entry of arr(j.formats)) {
    const f = obj(entry);
    const video = codecOf(f.vcodec);
    const audio = codecOf(f.acodec);
    // storyboards (thumbnail sheets) have neither codec and fall through
    if (video && audio) muxed.push(shape(f, video));
    else if (video) videoOnly.push(shape(f, video));
    else if (audio) audioOnly.push(shape(f, audio));
  }
  return {
    video: {
      id,
      link: VIDEO_ID.test(id) ? `https://www.youtube.com/watch?v=${id}` : null,
      title: str(j.title),
      duration_seconds: num(j.duration),
      is_live: j.is_live === true || j.live_status === "is_live",
      playability: { status: "OK" },
    },
    muxed,
    video_only: videoOnly,
    audio_only: audioOnly,
  };
}

interface YtFormat {
  codec: string;
  width: number | null;
  height: number | null;
  size: number | null;
  bitrate: number | null;
}

const ytFormat = (f: unknown): YtFormat => {
  const o = obj(f);
  return {
    codec: (arr<string>(o.codecs)[0] ?? "").split(".")[0] ?? "",
    width: num(o.width),
    height: num(o.height),
    size: num(o.size_bytes),
    bitrate: num(o.bitrate),
  };
};

const CODEC_NAME: Record<string, string> = { avc1: "H.264", vp9: "VP9", vp09: "VP9", av01: "AV1" };
const CODEC_RANK = (f: YtFormat) => (f.codec === "avc1" ? 0 : f.codec.startsWith("vp") ? 1 : 2); // H.264 plays everywhere

function youtube(data: unknown, tools: Tools): Resolved {
  const d = obj(data);
  const v = obj(d.video);
  const id = str(v.id) ?? "";
  if (v.is_live === true) throw new ApiError("not_supported", "Live streams can't be downloaded", "youtube");
  const status = str(obj(v.playability).status);
  if (status && status !== "OK") {
    throw new ApiError("not_supported", `YouTube won't play this video here (${obj(v.playability).reason ?? status})`, "youtube");
  }
  if (!tools.ytdlp || !tools.ffmpeg) {
    throw new ApiError("not_supported", "YouTube downloads need yt-dlp and ffmpeg, which aren't both installed on this server", "youtube");
  }
  const page = str(v.link) ?? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  const run = (args: string[], ext: string): Source => ({ kind: "ytdlp", page, args, ext, mode: "file", via: "youtube" });

  const audios = arr(d.audio_only).map(ytFormat).sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
  const audioSize = audios[0]?.size ?? null;

  // one quality per resolution, described by its most compatible codec
  const byRes = new Map<string, YtFormat>();
  const videos = [...arr(d.muxed), ...arr(d.video_only)]
    .map(ytFormat)
    .filter((f) => f.width && f.height)
    .sort((a, b) => area(b.width, b.height) - area(a.width, a.height) || CODEC_RANK(a) - CODEC_RANK(b));
  for (const f of videos) {
    const key = pLabel(f.width, f.height);
    const cur = byRes.get(key);
    if (!cur || CODEC_RANK(f) < CODEC_RANK(cur)) byRes.set(key, f);
  }
  const qualities: Quality[] = [...byRes].map(([label, f]) => {
    const res = Math.min(f.width!, f.height!);
    return {
      id: label,
      label: `${label} · ${CODEC_NAME[f.codec] ?? f.codec.toUpperCase()}`,
      width: f.width,
      height: f.height,
      size_bytes: f.size !== null && audioSize !== null ? f.size + audioSize : null,
      merged: true,
      // -S res:N = the best format not above that resolution; prefer H.264 + AAC
      sources: [run(["-f", "bv*+ba/b", "-S", `res:${res},vcodec:h264,acodec:aac`, "--merge-output-format", "mp4"], "mp4")],
    };
  });
  qualities.sort((a, b) => area(b.width, b.height) - area(a.width, a.height));
  if (!qualities.length) throw new ApiError("not_supported", "No downloadable format for this video", "youtube");
  const def = qualities.find((q) => Math.min(q.width!, q.height!) <= 1080) ?? qualities[qualities.length - 1]!;

  const thumbnail = id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
  return {
    platform: "youtube",
    post: { id, url: page, title: str(v.title), author: null, thumbnail },
    expires_at: null,
    items: [
      {
        index: 0,
        kind: "video",
        width: def.width,
        height: def.height,
        duration_seconds: num(v.duration_seconds),
        thumbnail,
        qualities,
        default_quality: def.id,
      },
    ],
    audio: {
      formats: {
        m4a: [run(["-f", "ba[ext=m4a]/ba", "-x", "--audio-format", "m4a"], "m4a")],
        mp3: [run(["-f", "ba", "-x", "--audio-format", "mp3", "--audio-quality", "2"], "mp3")],
      },
      default_format: "m4a",
      size_bytes: audioSize,
    },
  };
}

// ---- Instagram / Threads -------------------------------------------------------------------------

type Sized = { link: string | null; width: number | null; height: number | null; type: number | null };
const sized = (list: unknown): Sized[] =>
  arr(list).map((x) => {
    const o = obj(x);
    return { link: str(o.link), width: num(o.width), height: num(o.height), type: num(o.type) };
  });

function metaItem(index: number, o: Record<string, any>): MediaItem | null {
  const videos = sized(o.videos);
  const images = sized(o.images);
  if (!videos.length && str(o.video)) videos.push({ link: str(o.video), width: num(o.width), height: num(o.height), type: null });
  if (!images.length && str(o.image)) images.push({ link: str(o.image), width: num(o.width), height: num(o.height), type: null });
  const thumb = images.sort((a, b) => area(a.width, a.height) - area(b.width, b.height)).find((i) => i.link)?.link ?? null;
  if (videos.length) return videoItem(index, videos, { duration: num(o.duration_seconds), thumbnail: thumb, width: num(o.width), height: num(o.height) });
  return imageItem(index, images, thumb);
}

function instagram(data: unknown): Resolved {
  const d = obj(data);
  const slides = arr(d.carousel).length ? arr(d.carousel) : [d];
  const items = slides.map((s, i) => metaItem(i, obj(s))).filter((x): x is MediaItem => !!x);
  return {
    platform: "instagram",
    post: {
      id: str(d.code) ?? str(d.id) ?? "",
      url: str(d.link),
      title: null,
      author: str(obj(d.owner).username),
      thumbnail: items[0]?.thumbnail ?? null,
    },
    expires_at: null,
    items,
    audio: null,
  };
}

function threads(data: unknown): Resolved {
  const d = obj(data);
  const items = arr(d.items)
    .map((s, i) => metaItem(i, obj(s)))
    .filter((x): x is MediaItem => !!x);
  return {
    platform: "threads",
    post: {
      id: str(d.code) ?? str(d.id) ?? "",
      url: str(d.link),
      title: null,
      author: str(obj(d.author).username),
      thumbnail: items[0]?.thumbnail ?? null,
    },
    expires_at: null,
    items,
    audio: null,
  };
}

// ---- X ----------------------------------------------------------------------------------------

/** pbs.twimg.com/media/X.jpg -> original size (name=orig). */
function originalImage(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname === "pbs.twimg.com" && u.pathname.startsWith("/media/")) {
      const ext = u.pathname.match(/\.(\w+)$/)?.[1];
      const base = ext ? u.pathname.slice(0, -ext.length - 1) : u.pathname;
      return `https://pbs.twimg.com${base}?format=${u.searchParams.get("format") ?? ext ?? "jpg"}&name=orig`;
    }
  } catch {
    /* keep as is */
  }
  return url;
}

function twitter(data: unknown): Resolved {
  const t = obj(obj(data).tweet);
  const items: MediaItem[] = [];
  arr(t.media).forEach((m, i) => {
    const o = obj(m);
    const type = str(o.type);
    if (type === "video" || type === "animated_gif") {
      const variants = arr(o.video_variants)
        .map((x) => obj(x))
        .filter((x) => str(x.content_type) === "video/mp4" && str(x.link))
        .map((x) => {
          const dims = str(x.link)!.match(/\/(\d+)x(\d+)\//);
          return {
            link: str(x.link),
            width: dims ? Number(dims[1]) : null,
            height: dims ? Number(dims[2]) : null,
            bitrate: num(x.bitrate),
          };
        })
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
      if (!variants.length && str(o.video_link)) variants.push({ link: str(o.video_link), width: num(o.width), height: num(o.height), bitrate: null });
      const ms = num(o.duration_ms);
      const item = videoItem(i, variants, { duration: ms === null ? null : ms / 1000, thumbnail: str(o.image) });
      if (item) items.push(item);
    } else if (str(o.image)) {
      const item = imageItem(i, [{ link: originalImage(str(o.image)!), width: num(o.width), height: num(o.height) }, { link: str(o.image), width: null, height: null }], str(o.image));
      if (item) items.push(item);
    }
  });
  return {
    platform: "twitter",
    post: {
      id: str(t.id) ?? "",
      url: str(t.link),
      title: str(t.text),
      author: str(obj(t.author).username),
      thumbnail: items[0]?.thumbnail ?? null,
    },
    expires_at: null,
    items: items.map((it, i) => ({ ...it, index: i })),
    audio: null,
  };
}
