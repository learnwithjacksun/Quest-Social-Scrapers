import type { PlatformId } from "./types.js";

export interface Detected {
  platform: PlatformId;
  /** What the link points at. */
  type: "profile" | "post";
  /** Post id / shortcode, when the link carries one (share links don't). */
  id: string | null;
  /** Username / handle, when the link carries one. */
  username: string | null;
  url: string;
}

/** First path segments that are site pages, not usernames. */
const RESERVED: Record<string, Set<string>> = {
  twitter: new Set(["home", "explore", "i", "search", "hashtag", "settings", "messages", "notifications", "intent", "share", "login", "signup", "tos", "privacy"]),
  instagram: new Set(["explore", "stories", "accounts", "direct", "reels", "about", "developer", "legal", "popular", "web"]),
};

function parseUrl(input: string): URL | null {
  const s = input.trim();
  if (!s) return null;
  try {
    return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
}

/**
 * Works out platform and target from any public link: profile links, post
 * links, share links (vm.tiktok.com, youtu.be). Returns null for links it does
 * not recognize.
 */
export function detect(input: string): Detected | null {
  const u = parseUrl(input);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile|vm|vt)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  const url = u.toString();
  const first = parts[0] ?? "";

  // ---- TikTok
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    const isShare = /^(vm|vt)\./.test(u.hostname) || first === "t";
    if (isShare) return { platform: "tiktok", type: "post", id: null, username: null, url };
    const user = first.startsWith("@") ? first.slice(1) : null;
    const kind = parts[1];
    if ((kind === "video" || kind === "photo") && parts[2]) {
      return { platform: "tiktok", type: "post", id: parts[2], username: user, url };
    }
    if (user) return { platform: "tiktok", type: "profile", id: null, username: user, url };
    return null;
  }

  // ---- YouTube
  if (host === "youtu.be") {
    return first ? { platform: "youtube", type: "post", id: first, username: null, url } : null;
  }
  if (host === "youtube.com" || host === "music.youtube.com") {
    const v = u.searchParams.get("v");
    if (first === "watch" && v) return { platform: "youtube", type: "post", id: v, username: null, url };
    if (["shorts", "live", "embed", "v"].includes(first) && parts[1]) {
      return { platform: "youtube", type: "post", id: parts[1], username: null, url };
    }
    if (first.startsWith("@")) return { platform: "youtube", type: "profile", id: null, username: first.slice(1), url };
    if (first === "channel" && parts[1]) return { platform: "youtube", type: "profile", id: parts[1], username: null, url };
    if ((first === "c" || first === "user") && parts[1]) {
      return { platform: "youtube", type: "profile", id: null, username: parts[1], url };
    }
    return null;
  }

  // ---- X / Twitter
  if (["x.com", "twitter.com", "fxtwitter.com", "vxtwitter.com"].includes(host)) {
    if (!first || RESERVED.twitter!.has(first.toLowerCase())) return null;
    if (parts[1] === "status" && parts[2] && /^\d+$/.test(parts[2])) {
      return { platform: "twitter", type: "post", id: parts[2], username: first, url };
    }
    return { platform: "twitter", type: "profile", id: null, username: first, url };
  }

  // ---- Instagram
  if (host === "instagram.com") {
    if (["p", "reel", "reels", "tv"].includes(first) && parts[1]) {
      return { platform: "instagram", type: "post", id: parts[1], username: null, url };
    }
    if (parts[1] && ["p", "reel"].includes(parts[1]) && parts[2]) {
      return { platform: "instagram", type: "post", id: parts[2], username: first, url };
    }
    if (!first || RESERVED.instagram!.has(first.toLowerCase())) return null;
    return { platform: "instagram", type: "profile", id: null, username: first, url };
  }

  // ---- Threads
  if (host === "threads.com" || host === "threads.net") {
    const user = first.startsWith("@") ? first.slice(1) : null;
    if (user && parts[1] === "post" && parts[2]) {
      return { platform: "threads", type: "post", id: parts[2], username: user, url };
    }
    if (user) return { platform: "threads", type: "profile", id: null, username: user, url };
    return null;
  }

  return null;
}
