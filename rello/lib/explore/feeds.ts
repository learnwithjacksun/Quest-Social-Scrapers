import 'server-only'
import { cacheLife } from 'next/cache'
import { DEFAULT_REGION, isDiscoverSource, isRegion } from '@/lib/explore/catalog'
import { failureMessage, gw } from '@/lib/explore/gateway'
import { instagramTrends, postsFromRaw, xPlaces, xTrends, type TrendPlace } from '@/lib/explore/normalize/posts'
import { cursorOf } from '@/lib/explore/normalize/util'
import type { Creator, PlatformId, Post, Trend } from '@/lib/explore/types'

/**
 * What Discover shows: each platform's own public feeds (trending, charts, explore, "for you").
 * This is the same for everybody, so it is cached on the server for a few minutes: one request to the gateway
 * serves everyone who opens Discover meanwhile, instead of costing a scraper call each. The cache is keyed by
 * platform, source and country, never by person. Failures come back as { ok: false } rather than thrown: a thrown
 * error would lose its message crossing the cache boundary.
 */

export type FeedResult =
  | { ok: true; posts: Post[]; trends: Trend[]; creators: Creator[]; cursor: string | null }
  | { ok: false; error: string }

const SHARED = 'discover' // the shared identity the rate limiter counts feed misses under

export async function loadFeed(platform: PlatformId, source: string, region: string, place: string): Promise<FeedResult> {
  'use cache'
  // an entry is good for 10 minutes; a failure is only remembered for seconds so a hiccup doesn't stick
  const result = await fetchFeed(platform, source, region, place)
  if (result.ok) cacheLife({ stale: 60, revalidate: 600, expire: 3600 })
  else cacheLife('seconds')
  return result
}

async function fetchFeed(platform: PlatformId, source: string, regionIn: string, placeIn: string): Promise<FeedResult> {
  if (!isDiscoverSource(platform, source)) return { ok: false, error: 'That feed isn’t available.' }
  const country = isRegion(regionIn) ? regionIn : DEFAULT_REGION
  const woeid = /^\d{1,10}$/.test(placeIn) ? placeIn : '1' // 1 = worldwide
  const ok = (v: Partial<Extract<FeedResult, { ok: true }>>): FeedResult => ({ ok: true, posts: [], trends: [], creators: [], cursor: null, ...v })
  try {
    switch (platform) {
      case 'tiktok': {
        const raw = source === 'trending'
          ? await gw(SHARED, '/v1/tiktok/feed/trending', { country })
          : await gw(SHARED, '/v1/tiktok/feed/explore', { category: source, country })
        return ok({ posts: postsFromRaw('tiktok', raw) })
      }
      case 'youtube': {
        const raw = source === 'charts'
          ? await gw(SHARED, '/v1/youtube/charts', { chart: 'top_videos', country })
          : await gw(SHARED, '/v1/youtube/explore', { feed: source, country })
        return ok({ posts: postsFromRaw('youtube', raw) })
      }
      case 'instagram': {
        const { trends, creators } = instagramTrends(await gw(SHARED, '/v1/instagram/explore/trending'))
        return ok({ trends, creators })
      }
      case 'threads': {
        const raw = await gw(SHARED, '/v1/threads/feed', { country })
        return ok({ posts: postsFromRaw('threads', raw), cursor: cursorOf(raw) })
      }
      case 'twitter':
        return ok({ trends: xTrends(await gw(SHARED, '/v1/twitter/trends', { location: woeid })) })
    }
  } catch (error) {
    return { ok: false, error: failureMessage(error) }
  }
}

/** The places X reports trends for (changes a few times a year). */
export async function loadTrendPlaces(): Promise<TrendPlace[]> {
  'use cache'
  try {
    // worldwide first, then the rest by name
    const places = xPlaces(await gw(SHARED, '/v1/twitter/trends/locations'))
    cacheLife('days')
    return places.sort((a, b) => (a.woeid === 1 ? -1 : b.woeid === 1 ? 1 : a.label.localeCompare(b.label))).slice(0, 400)
  } catch {
    cacheLife('seconds')
    return [{ woeid: 1, label: 'Worldwide' }]
  }
}
