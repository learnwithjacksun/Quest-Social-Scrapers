/**
 * The shapes every platform is converted into. A field a platform does not
 * expose is null (never missing), so clients can rely on every key existing.
 */

export type PlatformId = "tiktok" | "youtube" | "twitter" | "instagram" | "threads";

export interface Author {
  id: string | null;
  username: string | null;
  name: string | null;
  avatar: string | null;
  verified: boolean | null;
  url: string | null;
}

export interface Profile {
  platform: PlatformId;
  id: string | null;
  username: string | null;
  name: string | null;
  bio: string | null;
  avatar: string | null;
  banner: string | null;
  website: string | null;
  url: string | null;
  verified: boolean | null;
  private: boolean | null;
  created_at: string | null;
  stats: {
    followers: number | null;
    following: number | null;
    posts: number | null;
    likes: number | null;
    views: number | null;
  };
  raw?: unknown;
}

export interface Media {
  type: "image" | "video" | "gif";
  /** Direct file link when the platform hands one out; null otherwise (e.g. YouTube). */
  url: string | null;
  thumbnail: string | null;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
}

export interface Post {
  platform: PlatformId;
  id: string | null;
  url: string | null;
  /** video, image, carousel (several media), or text (no media). */
  type: "video" | "image" | "carousel" | "text";
  /** True for TikTok videos, YouTube Shorts, Instagram reels. */
  is_short_form: boolean;
  title: string | null;
  text: string | null;
  language: string | null;
  /** ISO 8601. Null when the platform only gives relative time (see created_text). */
  created_at: string | null;
  /** Relative time as the platform shows it ("3 days ago"), when that is all there is. */
  created_text: string | null;
  author: Author | null;
  stats: {
    views: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    reposts: number | null;
    quotes: number | null;
    saves: number | null;
  };
  thumbnail: string | null;
  duration_seconds: number | null;
  media: Media[];
  hashtags: string[];
  mentions: string[];
  is_reply: boolean | null;
  raw?: unknown;
}

export interface Comment {
  platform: PlatformId;
  id: string | null;
  post_id: string | null;
  parent_id: string | null;
  url: string | null;
  text: string | null;
  created_at: string | null;
  created_text: string | null;
  author: Author | null;
  stats: { likes: number | null; replies: number | null };
  is_pinned: boolean | null;
  raw?: unknown;
}

export interface Page<T> {
  platform: PlatformId;
  items: T[];
  count: number;
  /** Total the platform reports (e.g. all comments on a post), when it does. */
  total: number | null;
  /** Pass back as ?cursor= for the next page. Null on the last page. */
  next_cursor: string | null;
  has_more: boolean;
  raw?: unknown;
}

/** One platform's converters. A missing method means the platform cannot do it. */
export interface Normalizer {
  profile(raw: any): Profile;
  post(raw: any): Post;
  userPosts(raw: any): Page<Post>;
  comments(raw: any): Page<Comment>;
  search?(raw: any): Page<Post>;
}
