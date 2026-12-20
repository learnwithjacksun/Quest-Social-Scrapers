import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiError, downloadUrlToFile, TooBigError } from "./api.js";
import { config } from "./config.js";

/**
 * YouTube backup: RapidAPI "YouTube Media Downloader" (DataFanatic), used only when the scraper
 * API fails on a YouTube link. Its answer is turned into the same shape as /v1/media, so send.js
 * can use it like any other post.
 *
 * Checked live on 2026-12-20: success is errorId "Success"; YouTube gives video and audio as
 * separate streams (no format with sound), so the bot joins them with ffmpeg (no re-encoding);
 * the googlevideo links download from other machines too. The free plan has 100 requests.
 */

let ffmpegReady = null;

/** Whether ffmpeg runs here (checked once). Without it the backup can't join video and audio. */
export function hasFfmpeg() {
  ffmpegReady ??= new Promise((resolve) => {
    const p = spawn(config.ffmpegPath, ["-version"], { stdio: "ignore" });
    p.on("error", () => resolve(false));
    p.on("exit", (code) => resolve(code === 0));
  });
  return ffmpegReady;
}

export const backupEnabled = () => Boolean(config.rapidApiKey);

const ID = /^[\w-]{11}$/;

/** The 11-character video id of a YouTube link (watch, youtu.be, shorts, live, embed), or null. */
export function youtubeId(link) {
  let u;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let id = null;
  if (host === "youtu.be") id = u.pathname.split("/")[1];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?#]+)/)?.[1] ?? null;
  }
  return id && ID.test(id) ? id : null;
}

const TIMEOUT_MS = 60_000;

/** GET /v2/video/details from RapidAPI. Throws ApiError. */
export async function rapidDetails(videoId) {
  const url = new URL(`${config.rapidApiBaseUrl || `https://${config.rapidApiHost}`}/v2/video/details`);
  url.searchParams.set("videoId", videoId);
  url.searchParams.set("urlAccess", "normal");
  url.searchParams.set("videos", "auto");
  url.searchParams.set("audios", "auto");
  let res;
  try {
    res = await fetch(url, {
      headers: { "x-rapidapi-key": config.rapidApiKey, "x-rapidapi-host": config.rapidApiHost },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new ApiError("network", `YouTube backup unreachable: ${err?.message ?? err}`);
  }
  const body = await res.json().catch(() => null);
  if (res.status === 429) throw new ApiError("rate_limited", body?.message ?? "YouTube backup quota reached");
  if (res.status === 401 || res.status === 403) throw new ApiError("unauthorized", body?.message ?? "YouTube backup refused the RapidAPI key");
  if (!res.ok || !body) throw new ApiError("upstream_error", body?.message ?? `YouTube backup answered ${res.status}`);
  if (body.status === false || (body.errorId && body.errorId !== "Success")) {
    const notFound = /notfound|unavailable|private|invalid/i.test(String(body.errorId ?? ""));
    throw new ApiError(notFound ? "not_found" : "upstream_error", `YouTube backup: ${body.errorId ?? "failed"}`);
  }
  return body;
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
const sizeOf = (f) => num(f.size) ?? num(f.contentLength);
const isMp4 = (f) => f.extension === "mp4" || /^video\/mp4|^audio\/mp4/.test(f.mimeType ?? "");
const isH264 = (f) => /avc1/.test(f.mimeType ?? "");

/** The best AAC (mp4) audio track: it joins an mp4 video without re-encoding. */
function bestAudio(details) {
  return (details?.audios?.items ?? [])
    .filter((a) => a?.url && isMp4(a))
    .sort((a, b) => (num(b.bitrate) ?? sizeOf(b) ?? 0) - (num(a.bitrate) ?? sizeOf(a) ?? 0))[0] ?? null;
}

/**
 * RapidAPI's details as a /v1/media-style manifest, or null when nothing usable.
 * mp4 videos only. One that has sound is used as it is; others are paired with the best AAC
 * audio (joined by ffmpeg). H.264 first: it plays on every phone. Then largest first.
 */
export function toManifest(details, link, { ffmpeg = true } = {}) {
  const audio = ffmpeg ? bestAudio(details) : null;
  const audioSize = audio ? sizeOf(audio) : null;
  const formats = (details?.videos?.items ?? [])
    .filter((f) => f?.url && isMp4(f) && (f.hasAudio || audio))
    .map((f, i) => {
      const own = sizeOf(f);
      return {
        id: `${f.quality ?? f.height ?? "v"}-${i}`,
        label: f.quality ?? (f.height ? `${f.height}p` : "video"),
        width: num(f.width),
        height: num(f.height),
        size_bytes: f.hasAudio ? own : own !== null && audioSize !== null ? own + audioSize : null,
        url: f.url,
        audioUrl: f.hasAudio ? null : audio.url,
        ext: "mp4",
        h264: isH264(f),
      };
    })
    .sort((a, b) => Number(b.h264) - Number(a.h264) || (b.size_bytes ?? 0) - (a.size_bytes ?? 0));
  if (!formats.length) return null;
  const best = formats[0];
  return {
    platform: "youtube",
    source: "backup",
    post: {
      id: details.id ?? youtubeId(link) ?? "",
      url: link,
      title: details.title ?? null,
      text: details.description ?? null,
      author: details.channel?.handle?.replace(/^@/, "") ?? null,
      thumbnail: details.thumbnails?.at?.(-1)?.url ?? null,
    },
    items: [
      {
        index: 0,
        kind: "video",
        width: best.width,
        height: best.height,
        duration_seconds: num(details.lengthSeconds),
        thumbnail: null,
        default_quality: best.id,
        download_url: null,
        qualities: formats,
      },
    ],
  };
}

/** The backup's manifest for a YouTube link. Throws ApiError when it can't help. */
export async function backupMedia(link) {
  const id = youtubeId(link);
  if (!id) throw new ApiError("bad_request", "Not a YouTube video link");
  const ffmpeg = await hasFfmpeg();
  const manifest = toManifest(await rapidDetails(id), link, { ffmpeg });
  if (!manifest) {
    throw new ApiError("not_supported", ffmpeg ? "YouTube backup found no mp4 format" : "YouTube backup needs ffmpeg to join video and audio (not installed)");
  }
  return manifest;
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(config.ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => {
      err = (err + d).slice(-2000);
    });
    p.on("error", reject);
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${err.trim().split("\n").at(-1)}`))));
  });
}

/**
 * Downloads a video stream and an audio stream and joins them into one mp4 (stream copy, fast).
 * Same result shape as downloadToFile. Throws TooBigError past maxBytes.
 */
export async function downloadJoined({ videoUrl, audioUrl, maxBytes, fallbackName }) {
  const video = await downloadUrlToFile({ url: videoUrl, maxBytes, fallbackName: "video.mp4" });
  let audio = null;
  try {
    audio = await downloadUrlToFile({ url: audioUrl, maxBytes: Math.max(1, maxBytes - video.bytes), fallbackName: "audio.m4a" });
    const dir = await mkdtemp(join(tmpdir(), "tg-bot-"));
    const cleanup = () => rm(dir, { recursive: true, force: true }).catch(() => {});
    const name = fallbackName.replace(/\.\w+$/, ".mp4");
    const path = join(dir, name);
    try {
      await runFfmpeg(["-y", "-loglevel", "error", "-i", video.path, "-i", audio.path, "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-movflags", "+faststart", path]);
      const { size } = await stat(path);
      if (size > maxBytes) throw new TooBigError(size);
      return { path, name, bytes: size, cleanup };
    } catch (err) {
      await cleanup();
      if (err instanceof TooBigError) throw err;
      throw new ApiError("download_failed", `Joining video and audio failed: ${err.message}`);
    }
  } finally {
    await video.cleanup();
    await audio?.cleanup();
  }
}
