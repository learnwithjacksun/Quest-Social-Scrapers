import type { Author, PlatformId, Post, PostMedia, PostStats } from '@/lib/explore/types'

/**
 * Small coercions, so a scraper's odd value never leaks a wrong type into the UI.
 * (The same idea as api/gateway/src/unified/util.ts, which is what the gateway's own unified routes use.)
 * Every mapper in this folder is defensive: a missing or malformed field becomes null, a list item that
 * can't be read is dropped, and nothing here throws.
 */

export const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : null

export const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null

export const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null)

export const arr = <T = unknown>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

export type Rec = Record<string, unknown>
export const obj = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})

export const stripAt = (v: unknown): string | null => str(v)?.replace(/^@/, '') ?? null

export function decodeSafe(v: string | null): string | null {
  if (!v || !/%[0-9A-Fa-f]{2}/.test(v)) return v
  try {
    return decodeURIComponent(v)
  } catch {
    return v
  }
}

/** "@GI%D4%BCMAR" -> a handle without "@", percent-decoded (YouTube sends some encoded). */
export const handle = (v: unknown): string | null => decodeSafe(stripAt(v))

/** Entities given as strings or objects ({name}, {tag}, {username}). */
export function names(list: unknown, ...keys: string[]): string[] {
  const out: string[] = []
  for (const item of arr(list)) {
    if (typeof item === 'string') out.push(item.replace(/^[#@]/, ''))
    else {
      const o = obj(item)
      const hit = keys.map((k) => str(o[k])).find(Boolean)
      if (hit) out.push(hit.replace(/^[#@]/, ''))
    }
  }
  return [...new Set(out)]
}

export const hashtagsIn = (text: string | null): string[] =>
  text
    ? [...new Set([...text.matchAll(/(?<![\p{L}\p{N}_&/])#[\p{L}\p{N}_#]+/gu)].flatMap((m) => m[0].split('#').filter(Boolean)))]
    : []

export const mentionsIn = (text: string | null): string[] =>
  text ? [...new Set([...text.matchAll(/(?:^|[^\w])@([\w.]{1,30}\w)/g)].map((m) => m[1]!))] : []

export function author(fields: Partial<Author>): Author | null {
  const a: Author = {
    id: fields.id ?? null,
    username: fields.username ?? null,
    name: fields.name ?? null,
    avatar: fields.avatar ?? null,
    verified: fields.verified ?? null,
    url: fields.url ?? null,
  }
  return a.id || a.username ? a : null
}

export function media(fields: Partial<PostMedia> & { type: PostMedia['type'] }): PostMedia {
  return {
    type: fields.type,
    url: fields.url ?? null,
    thumbnail: fields.thumbnail ?? null,
    width: fields.width ?? null,
    height: fields.height ?? null,
    duration_seconds: fields.duration_seconds ?? null,
  }
}

export function postType(items: PostMedia[]): Post['type'] {
  if (items.length > 1) return 'carousel'
  const only = items[0]
  if (!only) return 'text'
  return only.type === 'image' ? 'image' : 'video'
}

export const emptyStats = (): PostStats => ({
  views: null, likes: null, comments: null, shares: null, reposts: null, quotes: null, saves: null,
})

/** The cursor the next page needs: a non-empty string, else null. */
export const cursorOf = (raw: unknown): string | null => str(obj(raw).next_cursor)

export const hasMore = (raw: unknown): boolean => {
  const r = obj(raw)
  const next = str(r.next_cursor)
  return typeof r.has_more === 'boolean' ? r.has_more && next !== null : next !== null
}

/** Keeps the readable items of a list and drops the rest, never throwing. */
export function mapList<T>(list: unknown, map: (raw: unknown) => T | null): T[] {
  const out: T[] = []
  for (const raw of arr(list)) {
    try {
      const item = map(raw)
      if (item) out.push(item)
    } catch {
      // an item in a shape nobody expected: skip it, keep the rest
    }
  }
  return out
}

export type { PlatformId }
