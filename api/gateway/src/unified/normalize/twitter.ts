import type { Comment, Media, Normalizer, Post, Profile } from "../types.js";
import { arr, author, bool, media, names, num, obj, page, postType, str } from "../util.js";

const P = "twitter" as const;

function profile(raw: any): Profile {
  const u = obj(obj(raw).user);
  return {
    platform: P,
    id: str(u.id),
    username: str(u.username),
    name: str(u.name),
    bio: str(u.bio),
    avatar: str(u.profile_image),
    banner: str(u.banner),
    website: str(u.website),
    url: str(u.link),
    verified: u.is_verified === true || u.is_blue_verified === true ? true : bool(u.is_verified),
    private: bool(u.is_protected),
    created_at: str(u.created_at),
    stats: {
      followers: num(u.followers_count),
      following: num(u.following_count),
      posts: num(u.tweets_count),
      likes: num(u.likes_count),
      views: null,
    },
  };
}

function tweetAuthor(raw: unknown) {
  const a = obj(raw);
  return author({
    id: str(a.id),
    username: str(a.username),
    name: str(a.name),
    avatar: str(a.profile_image),
    verified: a.is_verified === true || a.is_blue_verified === true ? true : bool(a.is_verified),
    url: str(a.link),
  });
}

const MEDIA_TYPES: Record<string, Media["type"]> = { photo: "image", video: "video", animated_gif: "gif" };

function post(raw: any): Post {
  const r = obj(raw);
  const t = r.tweet && typeof r.tweet === "object" ? obj(r.tweet) : r;
  const s = obj(t.stats);
  const items = arr(t.media).map((m) => {
    const x = obj(m);
    const ms = num(x.duration_ms);
    return media({
      type: MEDIA_TYPES[String(x.type)] ?? "image",
      url: str(x.video_link) ?? str(x.image),
      thumbnail: str(x.image),
      width: num(x.width),
      height: num(x.height),
      duration_seconds: ms === null ? null : ms / 1000,
    });
  });
  const firstVideo = items.find((m) => m.type !== "image");
  return {
    platform: P,
    id: str(t.id),
    url: str(t.link),
    type: postType(items),
    is_short_form: false,
    title: null,
    text: str(t.text),
    language: str(t.language),
    created_at: str(t.created_at),
    created_text: null,
    author: tweetAuthor(t.author),
    stats: {
      views: num(s.views),
      likes: num(s.likes),
      comments: num(s.replies),
      shares: null,
      reposts: num(s.retweets),
      quotes: num(s.quotes),
      saves: num(s.bookmarks),
    },
    thumbnail: items[0]?.thumbnail ?? null,
    duration_seconds: firstVideo?.duration_seconds ?? null,
    media: items,
    hashtags: names(t.hashtags, "tag", "text", "name"),
    mentions: names(t.mentions, "username", "screen_name"),
    is_reply: bool(t.is_reply),
  };
}

function comment(raw: any, postId: string | null): Comment {
  const p = post(raw);
  const replyTo = obj(obj(raw).reply_to);
  return {
    platform: P,
    id: p.id,
    post_id: postId,
    parent_id: str(replyTo.id) ?? str(replyTo.tweet_id) ?? postId,
    url: p.url,
    text: p.text,
    created_at: p.created_at,
    created_text: null,
    author: p.author,
    stats: { likes: p.stats.likes, replies: p.stats.comments },
    is_pinned: null,
  };
}

export const twitter: Normalizer = {
  profile,
  post,
  // X shows logged-out visitors the latest posts only, with no cursor.
  userPosts: (raw) => page(P, arr(obj(raw).tweets).map(post), { has_more: false }),
  comments: (raw) => {
    const r = obj(raw);
    const postId = str(obj(r.tweet).id);
    return page(
      P,
      arr(r.replies).map((t) => comment(t, postId)),
      { total: r.total_replies, has_more: false },
    );
  },
  // no search: the X scraper has no post search (X requires a login for it)
};
