import type { Comment, Normalizer, Post, Profile } from "../types.js";
import { arr, author, bool, media, names, num, obj, page, postType, str } from "../util.js";

const P = "tiktok" as const;

function profile(raw: any): Profile {
  const r = obj(raw);
  const s = obj(r.stats);
  const bioLink = r.bio_link;
  return {
    platform: P,
    id: str(r.id),
    username: str(r.username),
    name: str(r.nickname),
    bio: str(r.biography),
    avatar: str(r.profile_picture),
    banner: null,
    website: str(bioLink) ?? str(obj(bioLink).link),
    url: str(r.link),
    verified: bool(r.is_verified),
    private: bool(r.is_private),
    created_at: str(r.created_at),
    stats: {
      followers: num(s.follower_count),
      following: num(s.following_count),
      posts: num(s.video_count),
      likes: num(s.like_count),
      views: null,
    },
  };
}

function tiktokAuthor(raw: unknown) {
  const a = obj(raw);
  return author({
    id: str(a.id),
    username: str(a.username),
    name: str(a.nickname),
    avatar: str(a.profile_picture),
    verified: bool(a.is_verified),
    url: str(a.link),
  });
}

function post(raw: any): Post {
  const r = obj(raw);
  const v = obj(r.video);
  const s = obj(r.stats);
  const images = arr(r.images);
  const items = images.length
    ? images.map((img) => {
        const i = obj(img);
        return media({ type: "image", url: str(i.link) ?? str(arr(i.links)[0]), width: num(i.width), height: num(i.height) });
      })
    : v.play_link || v.download_link || v.cover
      ? [
          media({
            type: "video",
            url: str(v.play_link) ?? str(v.download_link),
            thumbnail: str(v.cover) ?? str(r.cover),
            width: num(v.width),
            height: num(v.height),
            duration_seconds: num(v.duration_seconds),
          }),
        ]
      : [];
  return {
    platform: P,
    id: str(r.id),
    url: str(r.link),
    type: postType(items),
    is_short_form: true,
    title: str(r.title),
    text: str(r.description),
    language: str(r.language),
    created_at: str(r.created_at),
    created_text: null,
    author: tiktokAuthor(r.author),
    stats: {
      views: num(s.play_count),
      likes: num(s.like_count),
      comments: num(s.comment_count),
      shares: num(s.share_count),
      reposts: num(s.repost_count),
      quotes: null,
      saves: num(s.save_count),
    },
    thumbnail: str(r.cover) ?? str(v.cover),
    duration_seconds: num(v.duration_seconds),
    media: items,
    hashtags: names(r.hashtags, "name"),
    mentions: names(r.mentions, "username"),
    is_reply: null,
  };
}

function comment(raw: any): Comment {
  const c = obj(raw);
  return {
    platform: P,
    id: str(c.id),
    post_id: str(c.video_id),
    parent_id: str(c.parent_comment_id),
    url: str(c.link),
    text: str(c.text),
    created_at: str(c.created_at),
    created_text: null,
    author: tiktokAuthor(c.user),
    stats: { likes: num(c.like_count), replies: num(c.reply_count) },
    is_pinned: bool(c.is_pinned_by_author),
  };
}

export const tiktok: Normalizer = {
  profile,
  post,
  userPosts: (raw) => page(P, arr(obj(raw).videos).map(post), raw ?? {}),
  comments: (raw) => {
    const r = obj(raw);
    return page(P, arr(r.comments).map(comment), { ...r, total: r.total_count });
  },
  search: (raw) => page(P, arr(obj(raw).videos).map(post), raw ?? {}),
};
