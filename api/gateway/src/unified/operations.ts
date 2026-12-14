import { instagram } from "./normalize/instagram.js";
import { threads } from "./normalize/threads.js";
import { tiktok } from "./normalize/tiktok.js";
import { twitter } from "./normalize/twitter.js";
import { youtube } from "./normalize/youtube.js";
import type { Normalizer, PlatformId } from "./types.js";

export const NORMALIZERS: Record<PlatformId, Normalizer> = { tiktok, youtube, twitter, instagram, threads };

export type Operation = "profile" | "post" | "userPosts" | "comments" | "search";

export interface Call {
  /** Scraper path. */
  path: string;
  /** Scraper param that receives the user / post / query value. */
  param: string;
  /** Whether the scraper pages with ?cursor=. */
  cursor: boolean;
  /** Fixed extra params. */
  extra?: Record<string, string>;
}

/** Which scraper endpoint serves each unified operation. A missing entry = not supported. */
export const CALLS: Record<Operation, Partial<Record<PlatformId, Call>>> = {
  profile: {
    tiktok: { path: "/users/profile", param: "user", cursor: false },
    youtube: { path: "/channels/details", param: "channel", cursor: false },
    twitter: { path: "/users/profile", param: "user", cursor: false },
    instagram: { path: "/users/profile", param: "user", cursor: false },
    threads: { path: "/users/profile", param: "user", cursor: false },
  },
  post: {
    tiktok: { path: "/videos/details", param: "video", cursor: false },
    youtube: { path: "/videos/details", param: "video", cursor: false },
    twitter: { path: "/tweets/details", param: "tweet", cursor: false },
    instagram: { path: "/posts/details", param: "post", cursor: false },
    threads: { path: "/posts/details", param: "post", cursor: false },
  },
  userPosts: {
    tiktok: { path: "/users/videos", param: "user", cursor: true },
    youtube: { path: "/channels/videos", param: "channel", cursor: true },
    twitter: { path: "/users/tweets", param: "user", cursor: false },
    instagram: { path: "/users/posts", param: "user", cursor: true },
    threads: { path: "/users/threads", param: "user", cursor: true },
  },
  comments: {
    tiktok: { path: "/videos/comments", param: "video", cursor: true },
    youtube: { path: "/videos/comments", param: "video", cursor: true },
    twitter: { path: "/tweets/replies", param: "tweet", cursor: false },
    instagram: { path: "/posts/comments", param: "post", cursor: true },
    threads: { path: "/posts/replies", param: "post", cursor: false },
  },
  search: {
    tiktok: { path: "/search/videos", param: "query", cursor: true },
    youtube: { path: "/search", param: "query", cursor: true, extra: { type: "video" } },
    instagram: { path: "/search/keywords", param: "query", cursor: true },
    threads: { path: "/search/posts", param: "query", cursor: false },
  },
};

export const ALL_PLATFORMS: PlatformId[] = ["tiktok", "youtube", "twitter", "instagram", "threads"];

const ALIASES: Record<string, PlatformId> = {
  x: "twitter",
  twitter: "twitter",
  tiktok: "tiktok",
  tt: "tiktok",
  youtube: "youtube",
  yt: "youtube",
  instagram: "instagram",
  ig: "instagram",
  threads: "threads",
};

export function platformFromName(name: string): PlatformId | undefined {
  return ALIASES[name.trim().toLowerCase()];
}

export function supports(op: Operation, platform: PlatformId): boolean {
  return CALLS[op][platform] !== undefined;
}

/** Converts a scraper answer with the platform's normalizer for this operation. */
export function normalize(op: Operation, platform: PlatformId, raw: unknown) {
  const n = NORMALIZERS[platform];
  switch (op) {
    case "profile":
      return n.profile(raw);
    case "post":
      return n.post(raw);
    case "userPosts":
      return n.userPosts(raw);
    case "comments":
      return n.comments(raw);
    case "search":
      if (!n.search) throw new Error(`search not supported for ${platform}`);
      return n.search(raw);
  }
}
