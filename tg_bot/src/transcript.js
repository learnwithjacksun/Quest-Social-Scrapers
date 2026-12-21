import { stat } from "node:fs/promises";
import { join } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { transcribe, WHISPER_MAX_BYTES } from "./ai.js";
import { downloadToFile, downloadUrlToFile } from "./api.js";
import { ensureFfmpeg, runFfmpeg } from "./ffmpeg.js";

/**
 * 📝 Transcripts of a downloaded post's speech (Groq Whisper).
 * Audio comes from the gateway's audio track when the post has one, the backup's audio stream
 * for YouTube backup posts, or else the smallest video. ffmpeg squeezes it to mono 16 kHz MP3
 * (about 4 MB an hour), well under Whisper's 25 MB. Results are kept 6 hours per link.
 */

const SOURCE_MAX_BYTES = 300 * 1024 * 1024;
const MAX_SECONDS = 2 * 60 * 60;
const TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map();

export class TooLongError extends Error {}

const known = (q) => typeof q.size_bytes === "number" && q.size_bytes > 0;

async function fetchAudio(link, media) {
  const name = `${media.platform}-${media.post?.id || "post"}`;
  const video = (media.items ?? []).find((it) => it.kind === "video");
  if (media.source === "backup" && video) {
    const q = [...video.qualities].sort((a, b) => (a.size_bytes ?? Infinity) - (b.size_bytes ?? Infinity))[0];
    return downloadUrlToFile({ url: q.audioUrl ?? q.url, maxBytes: SOURCE_MAX_BYTES, fallbackName: `${name}.m4a` });
  }
  if (media.audio) {
    const formats = (media.audio.formats ?? []).map((f) => f.format);
    const format = formats.includes("m4a") ? "m4a" : media.audio.default_format;
    return downloadToFile({ link, item: "audio", format, maxBytes: SOURCE_MAX_BYTES, fallbackName: `${name}.${format ?? "m4a"}` });
  }
  if (!video) return null;
  const smallest = (video.qualities ?? []).filter(known).sort((a, b) => a.size_bytes - b.size_bytes)[0];
  return downloadToFile({ link, item: video.index, quality: smallest?.id ?? "smallest", maxBytes: SOURCE_MAX_BYTES, fallbackName: `${name}.mp4` });
}

/** The post's spoken words ("" when nobody talks). Throws TooLongError, ApiError, AiError. */
export async function transcriptFor(link, media) {
  const hit = cache.get(link);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.text;
  const video = (media.items ?? []).find((it) => it.kind === "video");
  if ((video?.duration_seconds ?? 0) > MAX_SECONDS) throw new TooLongError("Over two hours");

  const source = await fetchAudio(link, media);
  if (!source) return "";
  let dir = null;
  try {
    let path = source.path;
    if (await ensureFfmpeg()) {
      dir = await mkdtemp(join(tmpdir(), "tg-bot-"));
      path = join(dir, "speech.mp3");
      await runFfmpeg(["-y", "-loglevel", "error", "-i", source.path, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", path]);
    }
    if ((await stat(path)).size > WHISPER_MAX_BYTES) throw new TooLongError("Audio over 25 MB");
    const text = await transcribe(path);
    if (cache.size >= 500) cache.delete(cache.keys().next().value);
    cache.set(link, { text, at: Date.now() });
    return text;
  } finally {
    await source.cleanup();
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
