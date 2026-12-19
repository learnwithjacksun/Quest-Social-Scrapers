import type { Author, Comment, Creator, PlatformId, Post, PostMedia, Trend } from '@/lib/explore/types'
import { isPlatformId } from '@/lib/explore/types'
import {
  arr, author, bool, decodeSafe, emptyStats, handle, hashtagsIn, mapList, media, mentionsIn, names, num, obj, postType, str,
  type Rec,
} from '@/lib/explore/normalize/util'

/**
 * Turns answers into Rello's Post / Creator / Comment / Trend.
 *
 * Two kinds of input:
 *  1. The gateway's own unified answers (/v1/search, /v1/posts, /v1/profiles, ...): already in this shape, so they are
 *     only checked and coerced (`unified*`), never trusted.
 *  2. Raw platform answers from routes with no unified version (hashtags, TikTok users, trending, X trends, ...):
 *     mapped here, with the same field choices as api/gateway/src/unified/normalize/*, from each scraper's own output.
 */

// ---- the gateway's unified shapes, checked ---------------------------------------------------------

const authorOf = (raw: unknown): Author | null => {
  const a = obj(raw)
  return author({
    id: str(a.id), username: str(a.username), name: str(a.name), avatar: str(a.avatar), verified: bool(a.verified), url: str(a.url),
  })
}

const mediaOf = (raw: unknown): PostMedia | null => {
  const m = obj(raw)
  const type = m.type === 'image' || m.type === 'video' || m.type === 'gif' ? m.type : null
  if (!type) return null
  return media({
    type, url: str(m.url), thumbnail: str(m.thumbnail), width: num(m.width), height: num(m.height), duration_seconds: num(m.duration_seconds),
  })
}

export function unifiedPost(raw: unknown, fallback?: PlatformId): Post | null {
  const r = obj(raw)
  const platform = isPlatformId(r.platform) ? r.platform : fallback
  if (!platform) return null
  const s = obj(r.stats)
  const type = r.type === 'video' || r.type === 'image' || r.type === 'carousel' || r.type === 'text' ? r.type : 'text'
  const post: Post = {
    platform,
    id: str(r.id),
    url: str(r.url),
    type,
    is_short_form: r.is_short_form === true,
    title: str(r.title),
    text: str(r.text),
    language: str(r.language),
    created_at: str(r.created_at),
    created_text: str(r.created_text),
    author: authorOf(r.author),
    stats: {
      views: num(s.views), likes: num(s.likes), comments: num(s.comments), shares: num(s.shares),
      reposts: num(s.reposts), quotes: num(s.quotes), saves: num(s.saves),
    },
    thumbnail: str(r.thumbnail),
    duration_seconds: num(r.duration_seconds),
    media: mapList(r.media, mediaOf),
    hashtags: arr(r.hashtags).filter((h): h is string => typeof h === 'string'),
    mentions: arr(r.mentions).filter((h): h is string => typeof h === 'string'),
    is_reply: bool(r.is_reply),
  }
  // a post nobody can open or identify is not worth a card
  return post.id || post.url ? post : null
}

export function unifiedCreator(raw: unknown, fallback?: PlatformId): Creator | null {
  const r = obj(raw)
  const platform = isPlatformId(r.platform) ? r.platform : fallback
  if (!platform) return null
  const s = obj(r.stats)
  const creator: Creator = {
    platform,
    id: str(r.id),
    username: str(r.username),
    name: str(r.name),
    bio: str(r.bio),
    avatar: str(r.avatar),
    url: str(r.url),
    verified: bool(r.verified),
    followers: num(s.followers),
    following: num(s.following),
    posts: num(s.posts),
    likes: num(s.likes),
  }
  return creator.id || creator.username ? creator : null
}

export function unifiedComment(raw: unknown, fallback?: PlatformId): Comment | null {
  const r = obj(raw)
  const platform = isPlatformId(r.platform) ? r.platform : fallback
  if (!platform) return null
  const s = obj(r.stats)
  const comment: Comment = {
    platform,
    id: str(r.id),
    text: str(r.text),
    created_at: str(r.created_at),
    created_text: str(r.created_text),
    author: authorOf(r.author),
    likes: num(s.likes),
    replies: num(s.replies),
    pinned: bool(r.is_pinned),
  }
  return comment.text || comment.id ? comment : null
}

// ---- raw platform items -----------------------------------------------------------------------------

function base(platform: PlatformId): Post {
  return {
    platform, id: null, url: null, type: 'text', is_short_form: false, title: null, text: null, language: null,
    created_at: null, created_text: null, author: null, stats: emptyStats(), thumbnail: null, duration_seconds: null,
    media: [], hashtags: [], mentions: [], is_reply: null,
  }
}

/** a TikTok video from /feed/trending, /hashtags/videos, /music/videos, ... (same items as /search/videos) */
export function tiktokPost(raw: unknown): Post | null {
  const r = obj(raw)
  const v = obj(r.video)
  const s = obj(r.stats)
  const a = obj(r.author)
  const images = arr(r.images)
  const items = images.length
    ? images.map((img) => {
        const i = obj(img)
        return media({ type: 'image', url: str(i.link) ?? str(arr(i.links)[0]), width: num(i.width), height: num(i.height) })
      })
    : v.play_link || v.download_link || v.cover
      ? [media({ type: 'video', url: str(v.play_link) ?? str(v.download_link), thumbnail: str(v.cover) ?? str(r.cover), width: num(v.width), height: num(v.height), duration_seconds: num(v.duration_seconds) })]
      : []
  const post: Post = {
    ...base('tiktok'),
    id: str(r.id),
    url: str(r.link),
    type: postType(items),
    is_short_form: true,
    title: str(r.title),
    text: str(r.description),
    language: str(r.language),
    created_at: str(r.created_at),
    author: author({ id: str(a.id), username: str(a.username), name: str(a.nickname), avatar: str(a.profile_picture), verified: bool(a.is_verified), url: str(a.link) }),
    stats: { views: num(s.play_count), likes: num(s.like_count), comments: num(s.comment_count), shares: num(s.share_count), reposts: num(s.repost_count), quotes: null, saves: num(s.save_count) },
    thumbnail: str(r.cover) ?? str(v.cover),
    duration_seconds: num(v.duration_seconds),
    media: items,
    hashtags: names(r.hashtags, 'name'),
    mentions: names(r.mentions, 'username'),
  }
  return post.id || post.url ? post : null
}

const ytChannel = (raw: unknown): Author | null => {
  const c = obj(raw)
  return author({ id: str(c.id), username: handle(c.handle), name: decodeSafe(str(c.name)), avatar: str(c.thumbnail) ?? str(c.avatar), verified: bool(c.is_verified), url: str(c.link) })
}

/** a YouTube video row: search results, hashtag pages, Explore shelves and chart entries all share these keys */
export function youtubePost(raw: unknown): Post | null {
  const v = obj(raw)
  if (!['video', 'short', undefined].includes(v.type as string | undefined)) return null
  const thumb = str(v.thumbnail)
  const isShort = v.is_short === true || v.type === 'short' || /\/shorts\//.test(String(v.link ?? ''))
  const post: Post = {
    ...base('youtube'),
    id: str(v.id),
    url: str(v.link),
    type: 'video',
    is_short_form: isShort,
    title: str(v.title),
    text: str(v.description),
    created_at: str(v.published_at),
    created_text: str(v.published_time_text),
    author: ytChannel(v.channel),
    stats: { ...emptyStats(), views: num(v.view_count), likes: num(v.like_count), comments: num(v.comment_count) },
    thumbnail: thumb,
    duration_seconds: num(v.duration_seconds),
    media: [media({ type: 'video', thumbnail: thumb, duration_seconds: num(v.duration_seconds) })],
    hashtags: names(v.hashtags, 'name', 'tag'),
    is_reply: false,
  }
  return post.id || post.url ? post : null
}

const igAuthor = (raw: unknown): Author | null => {
  const a = obj(raw)
  return author({ id: str(a.id), username: str(a.username), name: str(a.full_name), avatar: str(a.profile_picture), verified: bool(a.is_verified), url: str(a.link) })
}

function igMedia(raw: unknown): PostMedia | null {
  const m = obj(raw)
  const video = m.video
  const videoLink = str(video) ?? str(obj(video).link)
  if (videoLink) {
    const v = obj(video)
    return media({ type: 'video', url: videoLink, thumbnail: str(m.image), width: num(v.width) ?? num(m.width), height: num(v.height) ?? num(m.height), duration_seconds: num(v.duration_seconds) })
  }
  const image = str(m.image)
  return image ? media({ type: 'image', url: image, thumbnail: image, width: num(m.width), height: num(m.height) }) : null
}

export function instagramPost(raw: unknown): Post | null {
  const r = obj(raw)
  const s = obj(r.stats)
  const slides = mapList(r.carousel, igMedia)
  const main = igMedia(r)
  const items = slides.length ? slides : main ? [main] : []
  const text = str(r.caption)
  const type = r.type === 'carousel' || (num(r.carousel_count) ?? 0) > 1 ? 'carousel' : postType(items)
  const post: Post = {
    ...base('instagram'),
    id: str(r.id),
    url: str(r.link),
    type,
    is_short_form: r.product_type === 'reel',
    title: str(r.title),
    text,
    created_at: str(r.published_at),
    author: igAuthor(r.owner),
    stats: { ...emptyStats(), views: num(s.play_count) ?? num(s.view_count), likes: num(s.like_count), comments: num(s.comment_count), reposts: num(s.repost_count) },
    thumbnail: str(r.image) ?? items[0]?.thumbnail ?? null,
    duration_seconds: items.find((m) => m.type === 'video')?.duration_seconds ?? null,
    media: items,
    hashtags: hashtagsIn(text),
    mentions: mentionsIn(text),
    is_reply: false,
  }
  return post.id || post.url ? post : null
}

const threadsAuthor = (raw: unknown): Author | null => {
  const a = obj(raw)
  return author({ id: str(a.id), username: str(a.username), name: str(a.full_name), avatar: str(a.profile_picture), verified: bool(a.is_verified), url: str(a.link) })
}

function threadsMedia(raw: unknown): PostMedia | null {
  const m = obj(raw)
  const video = str(m.video) ?? str(obj(m.video).link)
  const image = str(m.image)
  if (!video && !image) return null
  return media({ type: video ? 'video' : 'image', url: video ?? image, thumbnail: image, width: num(m.width), height: num(m.height) })
}

export function threadsPost(raw: unknown): Post | null {
  const r = obj(raw)
  const s = obj(r.stats)
  const m = obj(r.media)
  const items = mapList(arr(m.items).length ? arr(m.items) : r.media ? [m] : [], threadsMedia)
  const gif = str(obj(r.gif).link) ?? str(r.gif)
  if (!items.length && gif) items.push(media({ type: 'gif', url: gif }))
  const text = str(r.text)
  const post: Post = {
    ...base('threads'),
    id: str(r.id),
    url: str(r.link),
    type: postType(items),
    text,
    language: str(r.language),
    created_at: str(r.published_at),
    author: threadsAuthor(r.author),
    stats: { ...emptyStats(), likes: num(s.like_count), comments: num(s.reply_count), shares: num(s.share_count), reposts: num(s.repost_count), quotes: num(s.quote_count) },
    thumbnail: items[0]?.thumbnail ?? null,
    media: items,
    hashtags: [...new Set([...(str(obj(r.topic).name) ? [str(obj(r.topic).name)!] : []), ...hashtagsIn(text)])],
    mentions: names(r.mentions, 'username'),
    is_reply: bool(r.is_reply),
  }
  return post.id || post.url ? post : null
}

/** Threads lists are threads: {posts: [root, ...self-replies]}; the root is the item. */
export const threadsRoots = (threads: unknown): Post[] =>
  mapList(threads, (t) => threadsPost(arr(obj(t).posts)[0]))

// ---- raw list answers -> posts ------------------------------------------------------------------------

/** The posts in a raw platform answer that carries a list of videos/posts/threads. */
export function postsFromRaw(platform: PlatformId, raw: unknown): Post[] {
  const r = obj(raw)
  switch (platform) {
    case 'tiktok':
      return mapList(r.videos, tiktokPost)
    case 'youtube': {
      // search -> results, hashtag -> videos, charts -> entries, Explore -> sections[].items
      const rows = [...arr(r.results), ...arr(r.videos), ...arr(r.entries), ...arr(r.sections).flatMap((s) => arr(obj(s).items))]
      return mapList(rows, youtubePost)
    }
    case 'instagram':
      return mapList(r.posts, instagramPost)
    case 'threads':
      return threadsRoots(r.threads)
    default:
      return []
  }
}

// ---- people -----------------------------------------------------------------------------------------------

/** TikTok /search/users rows and Threads /search/users rows share these keys (nickname vs full_name differ) */
export function userRow(platform: 'tiktok' | 'threads', raw: unknown): Creator | null {
  const u = obj(raw)
  const creator: Creator = {
    platform,
    id: str(u.id),
    username: str(u.username),
    name: str(u.nickname) ?? str(u.full_name),
    bio: str(u.biography),
    avatar: str(u.profile_picture),
    url: str(u.link),
    verified: bool(u.is_verified),
    followers: num(u.follower_count),
    following: null,
    posts: null,
    likes: num(u.like_count),
  }
  return creator.id || creator.username ? creator : null
}

/** a channel row from YouTube /search?type=channel */
export function youtubeChannelRow(raw: unknown): Creator | null {
  const c = obj(raw)
  if (c.type !== 'channel') return null
  const creator: Creator = {
    platform: 'youtube',
    id: str(c.id),
    username: handle(c.handle),
    name: decodeSafe(str(c.name)),
    bio: str(c.description),
    avatar: str(c.thumbnail),
    url: str(c.link),
    verified: bool(c.is_verified),
    followers: num(c.subscriber_count),
    following: null,
    posts: num(c.video_count),
    likes: null,
  }
  return creator.id || creator.username ? creator : null
}

// ---- trends -----------------------------------------------------------------------------------------------

/** X /trends rows: {name, query, link, tweets_count} */
export function xTrends(raw: unknown): Trend[] {
  return mapList(obj(raw).trends, (t) => {
    const r = obj(t)
    const label = str(r.name)
    if (!label || r.is_promoted === true) return null
    return { platform: 'twitter' as const, label, query: str(r.query) ?? label, volume: num(r.tweets_count), url: str(r.link) ?? undefined }
  })
}

/** Instagram /explore/trending: sections of entries (keywords, categories, profiles); profiles are Creators */
export function instagramTrends(raw: unknown): { trends: Trend[]; creators: Creator[] } {
  const trends: Trend[] = []
  const creators: Creator[] = []
  for (const section of arr(obj(raw).sections)) {
    for (const entry of arr(obj(section).entries)) {
      try {
        const e = obj(entry)
        if (e.type === 'profile') {
          const u = obj(e.user)
          const creator: Creator = {
            platform: 'instagram', id: str(u.id), username: str(u.username), name: str(u.full_name), bio: null, avatar: str(u.profile_picture),
            url: str(u.link), verified: bool(u.is_verified), followers: num(e.follower_count), following: null, posts: null, likes: null,
          }
          if (creator.username) creators.push(creator)
        } else {
          const label = str(e.keyword)
          if (label) trends.push({ platform: 'instagram', label, query: label, volume: null, kind: e.type === 'category' ? 'category' : 'keyword' })
        }
      } catch {
        // skip an entry in an unexpected shape
      }
    }
  }
  return { trends, creators }
}

/** X /trends/locations: [{woeid, name, type, country}] for the place picker */
export type TrendPlace = { woeid: number; label: string }
export function xPlaces(raw: unknown): TrendPlace[] {
  return mapList(obj(raw).locations, (l) => {
    const r = obj(l)
    const woeid = num(r.woeid)
    const name = str(r.name)
    if (woeid === null || !name) return null
    const country = str(r.country)
    return { woeid, label: country && country !== name ? `${name}, ${country}` : name }
  })
}

export type { Rec }
