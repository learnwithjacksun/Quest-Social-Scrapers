/**
 * The shapes Rello works with for discovery, search and downloads. They mirror the scraper gateway's unified
 * shapes (api/gateway/src/unified/types.ts): a field a platform doesn't expose is null, never missing.
 * No 'server-only': the wizard and the cards (client and server components) share these.
 */

export type PlatformId = 'tiktok' | 'youtube' | 'twitter' | 'instagram' | 'threads'

export const PLATFORM_IDS: readonly PlatformId[] = ['tiktok', 'youtube', 'instagram', 'threads', 'twitter']

/** What people call them (the gateway says "twitter"; people say X). */
export const PLATFORM_LABELS: Record<PlatformId, string> = {
  tiktok: 'TikTok',
  youtube: 'YouTube',
  instagram: 'Instagram',
  threads: 'Threads',
  twitter: 'X',
}

export const isPlatformId = (value: unknown): value is PlatformId =>
  typeof value === 'string' && (PLATFORM_IDS as readonly string[]).includes(value)

/** "x" is accepted as an alias for twitter, as the gateway does. */
export function platformFrom(value: unknown): PlatformId | undefined {
  if (typeof value !== 'string') return undefined
  const v = value.trim().toLowerCase()
  return v === 'x' ? 'twitter' : isPlatformId(v) ? v : undefined
}

export type Author = {
  id: string | null
  username: string | null
  name: string | null
  avatar: string | null
  verified: boolean | null
  url: string | null
}

export type PostMedia = {
  type: 'image' | 'video' | 'gif'
  url: string | null
  thumbnail: string | null
  width: number | null
  height: number | null
  duration_seconds: number | null
}

export type PostStats = {
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  reposts: number | null
  quotes: number | null
  saves: number | null
}

export type Post = {
  platform: PlatformId
  id: string | null
  url: string | null
  type: 'video' | 'image' | 'carousel' | 'text'
  is_short_form: boolean
  title: string | null
  text: string | null
  language: string | null
  /** ISO 8601; null when the platform only gives relative time (created_text) */
  created_at: string | null
  created_text: string | null
  author: Author | null
  stats: PostStats
  thumbnail: string | null
  duration_seconds: number | null
  media: PostMedia[]
  hashtags: string[]
  mentions: string[]
  is_reply: boolean | null
}

/** A person/channel/account, from a profile lookup or a people search. */
export type Creator = {
  platform: PlatformId
  id: string | null
  username: string | null
  name: string | null
  bio: string | null
  avatar: string | null
  url: string | null
  verified: boolean | null
  followers: number | null
  following: number | null
  posts: number | null
  likes: number | null
}

export type Comment = {
  platform: PlatformId
  id: string | null
  text: string | null
  created_at: string | null
  created_text: string | null
  author: Author | null
  likes: number | null
  replies: number | null
  pinned: boolean | null
}

/** A trend or keyword, with where it leads (Search for most platforms, the platform itself for X). */
export type Trend = {
  platform: PlatformId
  label: string
  /** What to search for */
  query: string
  /** A count the platform reports (posts/tweets), when it does */
  volume: number | null
  /** Instagram: "keyword" | "category" | "profile" */
  kind?: string
  /** Where X's own page for this trend lives (X cannot be searched through the gateway) */
  url?: string
}

/** One page of anything, with the cursor for the next one. */
export type Page<T> = { items: T[]; cursor: string | null; hasMore: boolean }

/** One platform's answer inside a multi-platform search. */
export type Section<T> = ({ ok: true } & Page<T>) | { ok: false; error: string }

export type SectionedPage<T> = { platform: PlatformId; section: Section<T> }

// ---- downloads (GET /v1/media) ----------------------------------------------------------------

export type MediaQuality = { id: string; label: string; size_bytes: number | null; download_url: string }

export type MediaItem = {
  index: number
  kind: 'video' | 'image' | 'audio'
  width: number | null
  height: number | null
  duration_seconds: number | null
  thumbnail: string | null
  default_quality: string
  download_url: string
  qualities: MediaQuality[]
}

/** The gateway's answer, with every download link made absolute (see lib/explore/media.ts). */
export type MediaList = {
  platform: string
  post: { id: string; url: string | null; title: string | null; author: string | null; thumbnail: string | null }
  links_expire_at: string | null
  items: MediaItem[]
  audio: { default_format: string; formats: { format: string; download_url: string }[] } | null
  zip_url: string | null
}
