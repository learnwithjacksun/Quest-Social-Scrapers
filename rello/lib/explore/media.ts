import 'server-only'
import { cacheLife } from 'next/cache'
import { scraperEnv } from '@/lib/env'
import { UserError } from '@/lib/errors'
import { failureMessage, gw } from '@/lib/explore/gateway'
import { mapList, num, obj, str } from '@/lib/explore/normalize/util'
import type { MediaItem, MediaList } from '@/lib/explore/types'

/**
 * Downloads. The gateway's /v1/media lists every file of a post with SIGNED, relative links (valid 30 minutes,
 * no API key needed). Rello makes them absolute and hands them to the browser, which downloads straight from the
 * gateway: no file ever passes through Rello, and the API key never leaves the server.
 *
 * Only links that point at the gateway's own download path are accepted, so a malformed or hostile answer can't
 * turn a "Download" button into a link to somewhere else.
 */

const DOWNLOAD_PREFIX = '/v1/download/'

/** A gateway download path made absolute, or null if it isn't a gateway download link. */
export function absoluteDownload(path: unknown): string | null {
  if (typeof path !== 'string' || !path.startsWith(DOWNLOAD_PREFIX) || path.startsWith('//') || path.includes('..')) return null
  const base = new URL(scraperEnv().SCRAPER_API_URL)
  const url = new URL(path, base.origin)
  return url.origin === base.origin ? url.href : null
}

/** True when `url` is on the gateway's own origin under its download path (what the publish step may fetch). */
export function isGatewayDownload(url: string): boolean {
  try {
    const base = new URL(scraperEnv().SCRAPER_API_URL)
    const u = new URL(url)
    return u.origin === base.origin && u.pathname.startsWith(DOWNLOAD_PREFIX) && u.username === '' && u.password === ''
  } catch {
    return false
  }
}

function toMediaList(raw: unknown): MediaList | null {
  const r = obj(raw)
  const post = obj(r.post)
  const items = mapList(r.items, (i): MediaItem | null => {
    const item = obj(i)
    const kind = item.kind === 'video' || item.kind === 'image' || item.kind === 'audio' ? item.kind : null
    const link = absoluteDownload(item.download_url)
    if (!kind || !link) return null
    const qualities = mapList(item.qualities, (q) => {
      const quality = obj(q)
      const id = str(quality.id)
      const href = absoluteDownload(quality.download_url)
      return id && href ? { id, label: str(quality.label) ?? id, size_bytes: num(quality.size_bytes), download_url: href } : null
    })
    return {
      index: num(item.index) ?? 0,
      kind,
      width: num(item.width),
      height: num(item.height),
      duration_seconds: num(item.duration_seconds),
      thumbnail: str(item.thumbnail),
      default_quality: str(item.default_quality) ?? qualities[0]?.id ?? 'best',
      download_url: link,
      qualities,
    }
  })
  if (!items.length) return null
  const audioRaw = obj(r.audio)
  const formats = mapList(audioRaw.formats, (f) => {
    const format = str(obj(f).format)
    const href = absoluteDownload(obj(f).download_url)
    return format && href ? { format, download_url: href } : null
  })
  return {
    platform: str(r.platform) ?? 'unknown',
    post: {
      id: str(post.id) ?? '',
      url: str(post.url),
      title: str(post.title),
      author: str(post.author),
      thumbnail: str(post.thumbnail),
    },
    links_expire_at: str(r.links_expire_at),
    items,
    audio: formats.length ? { default_format: str(audioRaw.default_format) ?? formats[0]!.format, formats } : null,
    zip_url: absoluteDownload(r.zip_url),
  }
}

/** Fresh from the gateway: the publish step uses this (it needs links that are certainly still valid). */
export async function fetchMedia(who: string, url: string): Promise<MediaList> {
  const list = toMediaList(await gw(who, '/v1/media', { url }))
  if (!list) throw new UserError('There is nothing to download at that link.')
  return list
}

export type MediaResult = { ok: true; media: MediaList } | { ok: false; error: string }

/**
 * For the Downloads page: kept for a few minutes per person and link, so reopening or refreshing the page doesn't
 * ask the gateway (and the platform) again. The signed links last 30 minutes, so nothing older than 20 is served.
 */
export async function getMedia(who: string, url: string): Promise<MediaResult> {
  'use cache'
  try {
    const media = await fetchMedia(who, url)
    cacheLife({ stale: 30, revalidate: 600, expire: 1200 })
    return { ok: true, media }
  } catch (error) {
    cacheLife('seconds')
    return { ok: false, error: failureMessage(error) }
  }
}

