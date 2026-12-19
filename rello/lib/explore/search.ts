import 'server-only'
import { type SearchType, platformsFor, skippedFor } from '@/lib/explore/catalog'
import { failureMessage, gw } from '@/lib/explore/gateway'
import {
  postsFromRaw, unifiedCreator, unifiedPost, userRow, youtubeChannelRow,
} from '@/lib/explore/normalize/posts'
import { cursorOf, hasMore, mapList, obj } from '@/lib/explore/normalize/util'
import type { Creator, Page, PlatformId, Post, SectionedPage } from '@/lib/explore/types'
import { isPlatformId } from '@/lib/explore/types'
import { cleanHandle, cleanQuery, safeHref } from '@/lib/safe'

/**
 * Search: one request per platform (so one platform failing never hides the others, and each keeps its own
 * "load more" cursor). Which route answers what is in the table in lib/explore/catalog.ts; the unified routes
 * (/v1/search, /v1/profiles) already return Rello's shapes, the platform routes are mapped by normalize/posts.ts.
 */

export type SearchOutcome =
  | { kind: 'posts'; sections: SectionedPage<Post>[]; skipped: PlatformId[] }
  | { kind: 'people'; sections: SectionedPage<Creator>[]; skipped: PlatformId[] }
  /** a pasted link: go straight to the post or profile */
  | { kind: 'redirect'; href: string }

export type SearchInput = { platforms: PlatformId[]; type: SearchType; q: string }

/** "@Name", "https://…/@name" or "name" -> what the gateway wants for `user=` */
function profileTarget(platform: PlatformId, input: string): { user?: string; url?: string } {
  const text = input.trim()
  if (/^https?:\/\//i.test(text)) return { url: text }
  const name = cleanHandle(text)
  if (platform === 'youtube' && !/^UC[\w-]{20,}$/.test(name)) return { user: `@${name}` }
  return { user: name }
}

/** One platform, one page. Throws a UserError with something safe to show. */
export async function searchPlatform(
  who: string,
  platform: PlatformId,
  type: Exclude<SearchType, 'link'>,
  q: string,
  cursor?: string,
): Promise<Page<Post> | Page<Creator>> {
  switch (type) {
    case 'keyword': {
      const raw = await gw(who, '/v1/search', { platform, q, cursor })
      return { items: mapList(obj(raw).items, (p) => unifiedPost(p, platform)), cursor: cursorOf(raw), hasMore: hasMore(raw) }
    }
    case 'people': {
      if (platform === 'tiktok') {
        const raw = await gw(who, '/v1/tiktok/search/users', { query: q, cursor })
        return { items: mapList(obj(raw).users, (u) => userRow('tiktok', u)), cursor: cursorOf(raw), hasMore: hasMore(raw) }
      }
      if (platform === 'youtube') {
        const raw = await gw(who, '/v1/youtube/search', { query: q, type: 'channel', cursor })
        return { items: mapList(obj(raw).results, youtubeChannelRow), cursor: cursorOf(raw), hasMore: hasMore(raw) }
      }
      if (platform === 'threads') {
        const raw = await gw(who, '/v1/threads/search/users', { query: q })
        return { items: mapList(obj(raw).users, (u) => userRow('threads', u)), cursor: null, hasMore: false }
      }
      break
    }
    case 'profile': {
      const raw = await gw(who, '/v1/profiles', { platform, ...profileTarget(platform, q) })
      const creator = unifiedCreator(raw, platform)
      return { items: creator ? [creator] : [], cursor: null, hasMore: false }
    }
    case 'hashtag': {
      const tag = cleanHandle(q)
      const route: Partial<Record<PlatformId, [string, Record<string, string | undefined>]>> = {
        tiktok: ['/v1/tiktok/hashtags/videos', { hashtag: tag, cursor }],
        youtube: ['/v1/youtube/hashtags/videos', { hashtag: tag, cursor }],
        instagram: ['/v1/instagram/hashtags/posts', { tag, cursor }],
        threads: ['/v1/threads/search/tags', { tag }],
      }
      const call = route[platform]
      if (call) {
        const raw = await gw(who, call[0], call[1])
        return { items: postsFromRaw(platform, raw), cursor: cursorOf(raw), hasMore: hasMore(raw) }
      }
      break
    }
  }
  return { items: [], cursor: null, hasMore: false }
}

/** A pasted link -> where to send the person (the post's page, or the creator's). Throws a UserError. */
export async function resolveLink(who: string, link: string): Promise<string> {
  const raw = obj(await gw(who, '/v1/resolve', { url: link }))
  const platform = raw.platform
  const url = safeHref(raw.url) ?? safeHref(link)
  if (!isPlatformId(platform) || !url) return '/dashboard/search'
  if (raw.type === 'post') return `/dashboard/content?url=${encodeURIComponent(url)}`
  return `/dashboard/creator?url=${encodeURIComponent(url)}`
}

/** What the Search page shows. Never throws for one platform's failure: that platform's section says so. */
export async function runSearch(who: string, input: SearchInput): Promise<SearchOutcome> {
  const q = cleanQuery(input.q)
  const { type } = input
  if (type === 'link') return { kind: 'redirect', href: await resolveLink(who, q) }

  const platforms = platformsFor(type, input.platforms)
  const skipped = skippedFor(type, input.platforms)
  const sections = await Promise.all(
    platforms.map(async (platform) => {
      try {
        const page = await searchPlatform(who, platform, type, q)
        return { platform, section: { ok: true as const, ...page } }
      } catch (error) {
        return { platform, section: { ok: false as const, error: failureMessage(error) } }
      }
    }),
  )
  return type === 'keyword' || type === 'hashtag'
    ? { kind: 'posts', sections: sections as SectionedPage<Post>[], skipped }
    : { kind: 'people', sections: sections as SectionedPage<Creator>[], skipped }
}

