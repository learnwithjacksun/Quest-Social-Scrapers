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

const RESERVED = {
  twitter: new Set(["home", "explore", "i", "search", "hashtag", "settings", "messages", "notifications", "intent", "share", "login", "signup", "tos", "privacy"]),
  instagram: new Set(["explore", "stories", "accounts", "direct", "reels", "about", "developer", "legal", "popular", "web"]),
};

/**
 * Post or profile? Same rules as the gateway's detect.ts.
 * Returns { type: "post" | "profile", platform, username } or null when it can't tell.
 */
export function classifyLink(link) {
  let u;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile|vm|vt)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  const first = parts[0] ?? "";
  const post = (platform, username = null) => ({ type: "post", platform, username });
  const profile = (platform, username) => ({ type: "profile", platform, username });

  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    if (/^(vm|vt)\./.test(u.hostname) || first === "t") return post("tiktok");
    const user = first.startsWith("@") ? first.slice(1) : null;
    if (["video", "photo"].includes(parts[1]) && parts[2]) return post("tiktok", user);
    return user ? profile("tiktok", user) : null;
  }
  if (host === "youtu.be") return first ? post("youtube") : null;
  if (host === "youtube.com" || host === "music.youtube.com") {
    if ((first === "watch" && u.searchParams.get("v")) || (["shorts", "live", "embed", "v"].includes(first) && parts[1])) return post("youtube");
    if (first.startsWith("@")) return profile("youtube", first.slice(1));
    if (["channel", "c", "user"].includes(first) && parts[1]) return profile("youtube", parts[1]);
    return null;
  }
  if (["x.com", "twitter.com", "fxtwitter.com", "vxtwitter.com"].includes(host)) {
    if (!first || RESERVED.twitter.has(first.toLowerCase())) return null;
    if (parts[1] === "status" && /^\d+$/.test(parts[2] ?? "")) return post("twitter", first);
    return profile("twitter", first);
  }
  if (host === "instagram.com") {
    if (["p", "reel", "reels", "tv"].includes(first) && parts[1]) return post("instagram");
    if (["p", "reel"].includes(parts[1]) && parts[2]) return post("instagram", first);
    if (!first || RESERVED.instagram.has(first.toLowerCase())) return null;
    return profile("instagram", first);
  }
  if (host === "threads.com" || host === "threads.net") {
    const user = first.startsWith("@") ? first.slice(1) : null;
    if (user && parts[1] === "post" && parts[2]) return post("threads", user);
    return user ? profile("threads", user) : null;
  }
  return null;
}

/** A bare "@handle" (or "who is @handle"), for a creator lookup across platforms. */
export function findHandle(text) {
  const m = String(text ?? "").trim().match(/^(?:(?:who(?:'s| is)|check(?: out)?|look ?up|find|stalk)\s+)?@([A-Za-z0-9._]{2,30})\??$/i);
  return m ? m[1].replace(/\.$/, "") : null;
}
