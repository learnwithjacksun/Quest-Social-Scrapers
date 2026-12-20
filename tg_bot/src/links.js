/** Finds a supported post link in a message. The gateway does the real detection; this only filters chatter. */

const HOSTS = [
  "tiktok.com",
  "youtube.com",
  "youtu.be",
  "x.com",
  "twitter.com",
  "fxtwitter.com",
  "vxtwitter.com",
  "instagram.com",
  "threads.com",
  "threads.net",
];

export function isSupported(link) {
  let host;
  try {
    host = new URL(link).hostname.toLowerCase();
  } catch {
    return false;
  }
  return HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

/** The first supported link in the message text or its link entities, or null. */
export function findLink(message) {
  const text = message?.text ?? message?.caption ?? "";
  const entities = message?.entities ?? message?.caption_entities ?? [];
  const candidates = [];

  for (const e of entities) {
    if (e.type === "text_link" && e.url) candidates.push(e.url);
    if (e.type === "url") candidates.push(text.slice(e.offset, e.offset + e.length));
  }
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) candidates.push(m[0]);
  // "tiktok.com/..." typed without a scheme
  for (const m of text.matchAll(/(?:^|\s)((?:[\w-]+\.)*(?:tiktok\.com|youtu\.be|youtube\.com|x\.com|twitter\.com|instagram\.com|threads\.(?:com|net))\/[^\s<>"']+)/gi)) {
    candidates.push(`https://${m[1]}`);
  }

  for (const raw of candidates) {
    const link = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (isSupported(link)) return link.replace(/[).,!?]+$/, "");
  }
  return null;
}
