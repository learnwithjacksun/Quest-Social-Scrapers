import { InputFile } from "grammy";
import { absolute, ApiError, downloadToFile, downloadUrlToFile, TooBigError } from "./api.js";
import { say } from "./persona.js";
import { backupEnabled, backupMedia, downloadJoined } from "./youtube.js";

/** Downloads a post's files from the gateway and sends them to a chat. */

const ALBUM_MAX = 10; // Telegram's limit per media group

const known = (q) => typeof q.size_bytes === "number" && q.size_bytes > 0;

/**
 * The qualities to try for an item, best first, all expected to fit under maxBytes:
 * the default when it fits (or its size is unknown), then the largest known sizes that fit,
 * then the ones of unknown size. Empty when every size is known and too big.
 */
export function qualityCandidates(item, maxBytes) {
  const qs = item.qualities ?? [];
  if (!qs.length) return [null]; // let the gateway pick
  const out = [];
  const def = qs.find((q) => q.id === item.default_quality);
  if (def && (!known(def) || def.size_bytes <= maxBytes)) out.push(def);
  const fitting = qs.filter((q) => known(q) && q.size_bytes <= maxBytes && q !== def).sort((a, b) => b.size_bytes - a.size_bytes);
  out.push(...fitting);
  out.push(...qs.filter((q) => !known(q) && q !== def));
  return out;
}

const shortSide = (q) => (q.width && q.height ? Math.min(q.width, q.height) : Number(/(\d{3,4})p/.exec(q.label ?? q.id ?? "")?.[1]) || 0);

/** An item's qualities, highest resolution first (then the bigger file: better bitrate). */
export function qualityOrder(item) {
  return [...(item.qualities ?? [])].sort((a, b) => shortSide(b) - shortSide(a) || (b.size_bytes ?? 0) - (a.size_bytes ?? 0));
}

/** "1080p · H.265 (smaller; some players can't play it)" -> "1080p · H.265", for buttons. */
export const shortLabel = (q) => String(q.label || q.id || "Default").split(" (")[0];

/** "10.2 MB", or null when the size isn't known. */
export function sizeLabel(q) {
  if (!known(q)) return null;
  const mb = q.size_bytes / 1024 / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** The browser link of one quality (signed, valid 30 minutes). Backup qualities carry the stream link itself. */
export const qualityLink = (q, item) => q?.url ?? absolute(q?.download_url ?? item.download_url);

/** A browser link for the best version of the item. */
export function linkFor(item) {
  return qualityLink(qualityOrder(item)[0], item);
}

const extFor = (kind) => (kind === "image" ? "jpg" : kind === "audio" ? "m4a" : "mp4");

/**
 * Downloads one item, falling back to a lower quality when one turns out too big.
 * Returns the file, or { tooBig: item } when nothing fits (item: the one to link to).
 * With `chosen` (a quality the person picked), only that one is tried: when it's too big the
 * answer is { tooBig: item, quality: chosen }, so they get a link to exactly what they picked.
 * A YouTube download that fails at the gateway is retried once through the RapidAPI backup.
 */
async function fetchItem(media, link, item, maxBytes, chosen = null) {
  const fallbackName = `${media.platform}-${media.post?.id || "post"}-${item.index}.${extFor(item.kind)}`;
  if (chosen && known(chosen) && chosen.size_bytes > maxBytes) return { tooBig: item, quality: chosen };
  try {
    for (const q of chosen ? [chosen] : qualityCandidates(item, maxBytes)) {
      try {
        const name = fallbackName.replace(/\.\w+$/, `.${q?.ext ?? "mp4"}`);
        const file = q?.audioUrl
          ? await downloadJoined({ videoUrl: q.url, audioUrl: q.audioUrl, maxBytes, fallbackName: name })
          : q?.url
            ? await downloadUrlToFile({ url: q.url, maxBytes, fallbackName: name })
            : await downloadToFile({ link, item: item.index, quality: q?.id ?? null, maxBytes, fallbackName });
        return { ...file, item };
      } catch (err) {
        if (err instanceof TooBigError) {
          if (chosen) return { tooBig: item, quality: chosen };
          continue;
        }
        throw err;
      }
    }
    return { tooBig: item };
  } catch (err) {
    const canRetry = media.platform === "youtube" && media.source !== "backup" && backupEnabled() && err instanceof ApiError;
    if (!canRetry) throw err;
    console.warn(`YouTube download failed at the gateway (${err.code}); trying the backup`);
    media.backup ??= backupMedia(link); // once per post
    const backup = await media.backup.catch(() => {
      throw err; // the backup couldn't help either: report the first problem
    });
    // the backup has its own qualities: the picked one can't carry over, so the best that fits
    return fetchItem(backup, link, backup.items[0], maxBytes);
  }
}

const videoExtras = (item) => ({
  supports_streaming: true,
  ...(item.width ? { width: item.width } : {}),
  ...(item.height ? { height: item.height } : {}),
  ...(item.duration_seconds ? { duration: Math.round(item.duration_seconds) } : {}),
});

/** Sends one file the natural way; as a document when Telegram refuses that (big photo, odd format). */
async function sendOne(api, chatId, f, replyTo, keyboard = null) {
  const reply = {
    ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
    ...(keyboard ? { reply_markup: keyboard } : {}),
  };
  const input = () => new InputFile(f.path, f.name);
  try {
    if (f.item.kind === "video") return await api.sendVideo(chatId, input(), { ...videoExtras(f.item), ...reply });
    if (f.item.kind === "image") return await api.sendPhoto(chatId, input(), reply);
    if (f.item.kind === "audio") return await api.sendAudio(chatId, input(), reply);
  } catch (err) {
    if (!isBadRequest(err)) throw err;
  }
  return api.sendDocument(chatId, input(), reply);
}

const isBadRequest = (err) => err?.error_code === 400 || err?.error_code === 413;

/** Sends up to 10 files as an album. Audio can't share an album with photos and videos. */
async function sendAlbum(api, chatId, files, replyTo, keyboard = null) {
  if (files.length === 1) return [await sendOne(api, chatId, files[0], replyTo, keyboard)];
  const group = files.map((f) => {
    const media = new InputFile(f.path, f.name);
    if (f.item.kind === "video") return { type: "video", media, ...videoExtras(f.item) };
    if (f.item.kind === "audio") return { type: "audio", media };
    return { type: "photo", media };
  });
  const reply = replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {};
  try {
    return await api.sendMediaGroup(chatId, group, reply);
  } catch (err) {
    if (!isBadRequest(err)) throw err;
    // one bad file spoils the album: send them one by one
    const sent = [];
    for (const f of files) sent.push(await sendOne(api, chatId, f, replyTo));
    return sent;
  }
}

/** Splits items into albums of at most 10, keeping audio apart from photos and videos. */
export function albums(items) {
  const visual = items.filter((it) => it.kind !== "audio");
  const audio = items.filter((it) => it.kind === "audio");
  const out = [];
  for (const list of [visual, audio]) {
    for (let i = 0; i < list.length; i += ALBUM_MAX) out.push(list.slice(i, i + ALBUM_MAX));
  }
  return out;
}

/**
 * Sends every item of the post. Files that don't fit even at the smallest quality become a link.
 * quality: the one the person picked, for a post with one item (else the best that fits).
 * Returns { firstMessageId, sentFiles, links } so the caption can go below the media.
 */
export async function sendPost({ api, chatId, link, media, maxBytes, replyTo, onProgress, keyboard = null, quality = null }) {
  // keyboard: buttons for the media message itself; only possible when the post is one file (albums can't carry any)
  const items = (media.items ?? []).filter((it) => ["video", "image", "audio"].includes(it.kind));
  let firstMessageId = null;
  let sentFiles = 0;
  const tooBig = [];
  let done = 0;

  for (const batch of albums(items)) {
    const files = [];
    try {
      for (const item of batch) {
        await onProgress?.(done, items.length);
        const file = await fetchItem(media, link, item, maxBytes, items.length === 1 ? quality : null);
        done += 1;
        if (file.tooBig) tooBig.push(file);
        else files.push(file);
      }
      if (files.length) {
        await onProgress?.(done, items.length, "uploading");
        const sent = await sendAlbum(api, chatId, files, replyTo, items.length === 1 ? keyboard : null);
        firstMessageId ??= sent[0]?.message_id ?? null;
        sentFiles += files.length;
      }
    } finally {
      await Promise.all(files.map((f) => f.cleanup()));
    }
  }

  const links = tooBig.map(({ tooBig: item, quality: q }) => ({ item, quality: q ?? null, url: q ? qualityLink(q, item) : linkFor(item) }));
  if (links.length) {
    const mb = Math.round(maxBytes / 1024 / 1024);
    const picked = links.length === 1 && links[0].quality;
    const text = picked
      ? say.tooBigChosen([shortLabel(picked), sizeLabel(picked)].filter(Boolean).join(" · "), mb, links[0].url)
      : say.tooBig(mb, links.map(({ item, url }) => `${items.length > 1 ? `#${item.index + 1} ` : ""}${url}`).join("\n"));
    const msg = await api.sendMessage(chatId, text, { link_preview_options: { is_disabled: true }, ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}) });
    firstMessageId ??= msg.message_id;
  }
  return { firstMessageId, sentFiles, links, keyboardAttached: Boolean(keyboard && items.length === 1 && sentFiles === 1) };
}

/** 🎵 The post's sound track as an MP3, through the gateway (item=audio). Returns the sent message. */
export async function sendAudioTrack({ api, chatId, link, media, maxBytes, replyTo }) {
  const file = await downloadToFile({
    link,
    item: "audio",
    format: "mp3",
    maxBytes,
    fallbackName: `${media.platform}-${media.post?.id || "post"}.mp3`,
  });
  try {
    const title = (media.post?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || `${media.platform} audio`;
    return await api.sendAudio(chatId, new InputFile(file.path, file.name), {
      title,
      ...(media.post?.author ? { performer: `@${media.post.author}` } : {}),
      ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
    });
  } finally {
    await file.cleanup();
  }
}
