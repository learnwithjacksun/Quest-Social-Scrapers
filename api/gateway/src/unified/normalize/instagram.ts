import type { Comment, Media, Normalizer, Post, Profile } from "../types.js";
import { arr, author, bool, hashtagsIn, media, mentionsIn, num, obj, page, postType, str } from "../util.js";

const P = "instagram" as const;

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
    website: str(r.external_link) ?? str(obj(arr(r.bio_links)[0]).link),
    url: str(r.link),
    verified: bool(r.is_verified),
    private: bool(r.is_private),
    created_at: null,
    stats: {
      followers: num(r.follower_count),
      following: num(r.following_count),
      posts: num(r.post_count),
      likes: null,
      views: null,
    },
  };
}

function igAuthor(raw: unknown) {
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

/** One slide or the post itself: `video` is an object {link, width, ...} or a link. */
function igMedia(raw: unknown): Media | null {
  const m = obj(raw);
  const video = m.video;
  const videoLink = str(video) ?? str(obj(video).link);
  if (videoLink) {
    const v = obj(video);
    return media({
      type: "video",
      url: videoLink,
      thumbnail: str(m.image),
      width: num(v.width) ?? num(m.width),
      height: num(v.height) ?? num(m.height),
      duration_seconds: num(v.duration_seconds),
    });
  }
  const image = str(m.image);
  return image ? media({ type: "image", url: image, thumbnail: image, width: num(m.width), height: num(m.height) }) : null;
}

function post(raw: any): Post {
  const r = obj(raw);
  const s = obj(r.stats);
  const slides = arr(r.carousel).map(igMedia).filter((m): m is Media => m !== null);
  const main = igMedia(r);
  const items = slides.length ? slides : main ? [main] : [];
  const text = str(r.caption);
  // A carousel list item carries its count but not its slides (those come with /posts/details).
  const type = r.type === "carousel" || (num(r.carousel_count) ?? 0) > 1 ? "carousel" : postType(items);
  return {
    platform: P,
    id: str(r.id),
    url: str(r.link),
    type,
    is_short_form: r.product_type === "reel",
    title: str(r.title),
    text,
    language: null,
    created_at: str(r.published_at),
    created_text: null,
    author: igAuthor(r.owner),
    stats: {
      views: num(s.play_count) ?? num(s.view_count),
      likes: num(s.like_count),
      comments: num(s.comment_count),
      shares: null,
      reposts: num(s.repost_count),
      quotes: null,
      saves: null,
    },
    thumbnail: str(r.image) ?? items[0]?.thumbnail ?? null,
    duration_seconds: items.find((m) => m.type === "video")?.duration_seconds ?? null,
    media: items,
    hashtags: hashtagsIn(text),
    mentions: mentionsIn(text),
    is_reply: false,
  };
}

function comment(raw: any, postId: string | null): Comment {
  const c = obj(raw);
  return {
    platform: P,
    id: str(c.id),
    post_id: postId,
    parent_id: str(c.parent_comment_id),
    url: null,
    text: str(c.text),
    created_at: str(c.created_at),
    created_text: null,
    author: igAuthor(c.user),
    stats: { likes: num(c.like_count), replies: num(c.reply_count) },
    is_pinned: null,
  };
}

export const instagram: Normalizer = {
  profile,
  post,
  userPosts: (raw) => page(P, arr(obj(raw).posts).map(post), raw ?? {}),
  comments: (raw) => {
    const r = obj(raw);
    const postId = str(r.post_id);
    return page(P, arr(r.comments).map((c) => comment(c, postId)), r);
  },
  search: (raw) => page(P, arr(obj(raw).posts).map(post), raw ?? {}),
};
