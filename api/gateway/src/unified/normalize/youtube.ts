import type { Author, Comment, Normalizer, Post, Profile } from "../types.js";
import { arr, author, bool, decodeSafe, emptyStats, handle, media, names, num, obj, page, str } from "../util.js";

const P = "youtube" as const;

function profile(raw: any): Profile {
  const c = obj(obj(raw).channel);
  return {
    platform: P,
    id: str(c.id),
    username: handle(c.handle),
    name: decodeSafe(str(c.name)),
    bio: str(c.description),
    avatar: str(c.avatar),
    banner: str(c.banner),
    website: str(obj(arr(c.links)[0]).link),
    url: str(c.link),
    verified: bool(c.is_verified),
    private: false,
    created_at: str(c.joined_date),
    stats: {
      followers: num(c.subscriber_count),
      following: null,
      posts: num(c.video_count),
      likes: null,
      views: num(c.view_count),
    },
  };
}

function channelAuthor(raw: unknown): Author | null {
  const c = obj(raw);
  return author({
    id: str(c.id),
    username: handle(c.handle),
    name: decodeSafe(str(c.name)), // comment authors are named by their (encoded) handle
    avatar: str(c.thumbnail) ?? str(c.avatar),
    verified: bool(c.is_verified),
    url: str(c.link),
  });
}

/**
 * A video from /videos/details ({video: {...}}) or a list item from
 * /channels/videos or /search. List items carry relative time only.
 */
function post(raw: any, fallbackAuthor: Author | null = null): Post {
  const r = obj(raw);
  const v = r.video && typeof r.video === "object" && !Array.isArray(r.video) && r.video.id ? obj(r.video) : r;
  const isShort = v.is_short === true || v.type === "short" || /\/shorts\//.test(String(v.link ?? ""));
  const thumb = str(v.thumbnail);
  return {
    platform: P,
    id: str(v.id),
    url: str(v.link),
    type: "video",
    is_short_form: isShort,
    title: str(v.title),
    text: str(v.description),
    language: null,
    created_at: str(v.published_at),
    created_text: str(v.published_time_text),
    author: channelAuthor(v.channel) ?? fallbackAuthor,
    stats: {
      ...emptyStats(),
      views: num(v.view_count),
      likes: num(v.like_count),
      comments: num(v.comment_count),
    },
    thumbnail: thumb,
    duration_seconds: num(v.duration_seconds),
    // YouTube hands out no direct file link here; use /v1/youtube/videos/streams for that.
    media: [media({ type: "video", url: null, thumbnail: thumb, duration_seconds: num(v.duration_seconds) })],
    hashtags: names(v.hashtags, "name", "tag"),
    mentions: [],
    is_reply: false,
  };
}

function comment(raw: any, postId: string | null): Comment {
  const c = obj(raw);
  return {
    platform: P,
    id: str(c.id),
    post_id: postId,
    parent_id: null,
    url: str(c.link),
    text: str(c.text),
    created_at: str(c.published_at),
    created_text: str(c.published_time_text),
    author: channelAuthor(c.author),
    stats: { likes: num(c.like_count), replies: num(c.reply_count) },
    is_pinned: bool(c.is_pinned),
  };
}

const isVideo = (item: unknown) => ["video", "short"].includes(String(obj(item).type));

export const youtube: Normalizer = {
  profile,
  post: (raw) => post(raw),
  userPosts: (raw) => {
    const r = obj(raw);
    const owner = channelAuthor(r.channel);
    return page(P, arr(r.videos).filter(isVideo).map((v) => post(v, owner)), { next_cursor: r.next_cursor });
  },
  comments: (raw) => {
    const r = obj(raw);
    const postId = str(obj(r.video).id);
    return page(
      P,
      arr(r.comments).map((c) => comment(c, postId)),
      { next_cursor: r.next_cursor, total: r.total_count },
    );
  },
  search: (raw) => {
    const r = obj(raw);
    return page(P, arr(r.results).filter(isVideo).map((v) => post(v)), {
      next_cursor: r.next_cursor,
      total: r.estimated_total_count,
    });
  },
};
