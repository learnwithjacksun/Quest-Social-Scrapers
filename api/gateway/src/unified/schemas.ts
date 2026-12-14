/**
 * JSON Schemas of the unified shapes, for the OpenAPI docs. They mirror
 * src/unified/types.ts; responses are serialized by the routes themselves.
 */
const S = { type: ["string", "null"] } as const;
const N = { type: ["number", "null"] } as const;
const B = { type: ["boolean", "null"] } as const;
const PLATFORM = { type: "string", enum: ["tiktok", "youtube", "twitter", "instagram", "threads"] } as const;

const Author = {
  $id: "Author",
  type: ["object", "null"],
  properties: { id: S, username: S, name: S, avatar: S, verified: B, url: S },
};

const Media = {
  $id: "Media",
  type: "object",
  properties: {
    type: { type: "string", enum: ["image", "video", "gif"] },
    url: { ...S, description: "Direct file link, when the platform gives one (YouTube does not)" },
    thumbnail: S,
    width: N,
    height: N,
    duration_seconds: N,
  },
};

const Profile = {
  $id: "Profile",
  type: "object",
  properties: {
    platform: PLATFORM,
    id: S,
    username: S,
    name: S,
    bio: S,
    avatar: S,
    banner: S,
    website: S,
    url: S,
    verified: B,
    private: B,
    created_at: S,
    stats: {
      type: "object",
      properties: { followers: N, following: N, posts: N, likes: N, views: N },
    },
    raw: { description: "The scraper's original answer (include_raw=true)" },
  },
};

const Post = {
  $id: "Post",
  type: "object",
  properties: {
    platform: PLATFORM,
    id: S,
    url: S,
    type: { type: "string", enum: ["video", "image", "carousel", "text"] },
    is_short_form: { type: "boolean", description: "TikTok videos, YouTube Shorts, Instagram reels" },
    title: S,
    text: S,
    language: S,
    created_at: { ...S, description: "ISO 8601; null when only relative time is known" },
    created_text: { ...S, description: 'Relative time as shown by the platform, e.g. "3 days ago"' },
    author: { $ref: "Author#" },
    stats: {
      type: "object",
      properties: { views: N, likes: N, comments: N, shares: N, reposts: N, quotes: N, saves: N },
    },
    thumbnail: S,
    duration_seconds: N,
    media: { type: "array", items: { $ref: "Media#" } },
    hashtags: { type: "array", items: { type: "string" } },
    mentions: { type: "array", items: { type: "string" } },
    is_reply: B,
    raw: {},
  },
};

const Comment = {
  $id: "Comment",
  type: "object",
  properties: {
    platform: PLATFORM,
    id: S,
    post_id: S,
    parent_id: S,
    url: S,
    text: S,
    created_at: S,
    created_text: S,
    author: { $ref: "Author#" },
    stats: { type: "object", properties: { likes: N, replies: N } },
    is_pinned: B,
  },
};

const pageOf = (id: string, item: string) => ({
  $id: id,
  type: "object",
  properties: {
    platform: PLATFORM,
    items: { type: "array", items: { $ref: `${item}#` } },
    count: { type: "integer" },
    total: { ...N, description: "Total the platform reports, when it does" },
    next_cursor: { ...S, description: "Pass back as cursor= for the next page; null on the last page" },
    has_more: { type: "boolean" },
    raw: {},
  },
});

const MultiResult = {
  $id: "MultiResult",
  type: "object",
  description: "Answer when several platforms are asked at once. One failing doesn't fail the others.",
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        properties: {
          platform: PLATFORM,
          ok: { type: "boolean" },
          data: { description: "The Profile / page, when ok" },
          error: {
            type: "object",
            properties: { code: { type: "string" }, message: { type: "string" } },
          },
        },
      },
    },
  },
};

export const unifiedSchemas = {
  Author,
  Media,
  Profile,
  Post,
  Comment,
  PostPage: pageOf("PostPage", "Post"),
  CommentPage: pageOf("CommentPage", "Comment"),
  MultiResult,
};
