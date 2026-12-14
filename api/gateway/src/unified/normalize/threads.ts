import type { Comment, Media, Normalizer, Post, Profile } from "../types.js";
import { arr, author, bool, hashtagsIn, media, names, num, obj, page, postType, str } from "../util.js";

const P = "threads" as const;

function profile(raw: any): Profile {
  const r = obj(raw);
  return {
    platform: P,
    id: str(r.id),
    username: str(r.username),
    name: str(r.full_name),
    bio: str(r.biography),
    avatar: str(r.profile_picture),
    banner: null,
    website: str(obj(arr(r.bio_links)[0]).link) ?? str(obj(arr(r.bio_links)[0]).url),
    url: str(r.link),
    verified: bool(r.is_verified),
    private: bool(r.is_private),
    created_at: null,
    stats: { followers: num(r.follower_count), following: null, posts: null, likes: null, views: null },
  };
}

function threadsAuthor(raw: unknown) {
  const a = obj(raw);
  return author({
    id: str(a.id),
    username: str(a.username),
    name: str(a.full_name),
    avatar: str(a.profile_picture),
    verified: bool(a.is_verified),
    url: str(a.link),
  });
}

function oneMedia(raw: unknown): Media | null {
  const m = obj(raw);
  const video = str(m.video) ?? str(obj(m.video).link);
  const image = str(m.image);
  if (!video && !image) return null;
  return media({
    type: video ? "video" : "image",
    url: video ?? image,
    thumbnail: image,
    width: num(m.width),
    height: num(m.height),
  });
}

function post(raw: any): Post {
  const r = obj(raw);
  const s = obj(r.stats);
  const m = obj(r.media);
  const items = (arr(m.items).length ? arr(m.items) : r.media ? [m] : [])
    .map(oneMedia)
    .filter((x): x is Media => x !== null);
  const gif = str(obj(r.gif).link) ?? str(r.gif);
  if (!items.length && gif) items.push(media({ type: "gif", url: gif }));
  const text = str(r.text);
  return {
    platform: P,
    id: str(r.id),
    url: str(r.link),
    type: postType(items),
    is_short_form: false,
    title: null,
    text,
    language: str(r.language),
    created_at: str(r.published_at),
    created_text: null,
    author: threadsAuthor(r.author),
    stats: {
      views: null,
      likes: num(s.like_count),
      comments: num(s.reply_count),
      shares: num(s.share_count),
      reposts: num(s.repost_count),
      quotes: num(s.quote_count),
      saves: null,
    },
    thumbnail: items[0]?.thumbnail ?? null,
    duration_seconds: null,
    media: items,
    hashtags: [...new Set([...(str(obj(r.topic).name) ? [str(obj(r.topic).name)!] : []), ...hashtagsIn(text)])],
    mentions: names(r.mentions, "username"),
    is_reply: bool(r.is_reply),
  };
}

/** List endpoints return threads: {posts: [root, ...self-replies]}. The root is the item. */
const rootPosts = (threads: unknown): Post[] =>
  arr(threads)
    .map((t) => arr(obj(t).posts)[0])
    .filter(Boolean)
    .map(post);

function comment(raw: any, postId: string | null, pinned: boolean): Comment {
  const p = post(raw);
  return {
    platform: P,
    id: p.id,
    post_id: postId,
    parent_id: postId,
    url: p.url,
    text: p.text,
    created_at: p.created_at,
    created_text: null,
    author: p.author,
    stats: { likes: p.stats.likes, replies: p.stats.comments },
    is_pinned: pinned,
  };
}

export const threads: Normalizer = {
  profile,
  post,
  userPosts: (raw) => page(P, rootPosts(obj(raw).threads), raw ?? {}),
  comments: (raw) => {
    const r = obj(raw);
    const postId = str(obj(r.post).id);
    const first = (t: unknown) => arr(obj(t).posts)[0] ?? t;
    const pinned = arr(r.pinned_replies).map((t) => comment(first(t), postId, true));
    const seen = new Set(pinned.map((c) => c.id));
    const rest = arr(r.replies)
      .map((t) => comment(first(t), postId, false))
      .filter((c) => !seen.has(c.id));
    // Threads shows logged-out visitors one page of replies, with no cursor.
    return page(P, [...pinned, ...rest], { total: r.reply_count, has_more: false });
  },
  search: (raw) => page(P, rootPosts(obj(raw).threads), { has_more: false }),
};
