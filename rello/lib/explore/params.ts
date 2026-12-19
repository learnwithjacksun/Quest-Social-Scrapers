import { DEFAULT_REGION, isDiscoverSource, isRegion, isSearchType, type SearchType } from '@/lib/explore/catalog'
import { PLATFORM_IDS, platformFrom, type PlatformId } from '@/lib/explore/types'
import { cleanQuery } from '@/lib/safe'

/**
 * The address bar is the state of Search and Discover: shareable, back-button friendly, and it works without
 * JavaScript. These turn the raw ?query into checked values, and values back into an address. Pure: no
 * 'server-only', the wizard (client) uses them too.
 */

export type RawParams = Record<string, string | string[] | undefined>
const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value)

// ---- Search -----------------------------------------------------------------------------------------

export type SearchState = { platforms: PlatformId[]; type: SearchType | null; q: string }

/** "tiktok,youtube", "all", or "x" -> checked platform ids, in the standard order, no duplicates. */
export function parsePlatforms(value: string | undefined): PlatformId[] {
  if (!value) return []
  if (value.trim().toLowerCase() === 'all') return [...PLATFORM_IDS]
  const picked = new Set(value.split(',').map(platformFrom).filter((p): p is PlatformId => !!p))
  return PLATFORM_IDS.filter((p) => picked.has(p))
}

export function parseSearch(params: RawParams): SearchState {
  const type = first(params.t)
  return {
    platforms: parsePlatforms(first(params.p)),
    type: isSearchType(type) ? type : null,
    q: cleanQuery(first(params.q)),
  }
}

/** The Search address for a state. All five platforms are written as "all". */
export function searchHref(state: { platforms: readonly PlatformId[]; type: SearchType | null; q?: string }): string {
  const query = new URLSearchParams()
  if (state.platforms.length) query.set('p', state.platforms.length === PLATFORM_IDS.length ? 'all' : state.platforms.join(','))
  if (state.type) query.set('t', state.type)
  if (state.q) query.set('q', state.q)
  const text = query.toString()
  return text ? `/dashboard/search?${text}` : '/dashboard/search'
}

/** Whether a state is complete enough to run. */
export const isRunnable = (s: SearchState): s is SearchState & { type: SearchType } => s.platforms.length > 0 && s.type !== null && s.q.length > 0

// ---- Discover -----------------------------------------------------------------------------------------

export type DiscoverTab = 'trending' | 'saved' | 'recent'
export type DiscoverState = { tab: DiscoverTab; platform: PlatformId; source: string; region: string; place: string }

const DEFAULT_SOURCE: Record<PlatformId, string> = { tiktok: 'trending', youtube: 'charts', instagram: 'trending', threads: 'feed', twitter: 'trends' }

export function parseDiscover(params: RawParams): DiscoverState {
  const tabValue = first(params.tab)
  const tab: DiscoverTab = tabValue === 'saved' || tabValue === 'recent' ? tabValue : 'trending'
  const platform = platformFrom(first(params.p)) ?? 'tiktok'
  const source = first(params.s)
  const region = first(params.r)
  const place = first(params.place)
  return {
    tab,
    platform,
    source: isDiscoverSource(platform, source) ? source : DEFAULT_SOURCE[platform],
    region: isRegion(region) ? region : DEFAULT_REGION,
    place: place && /^\d{1,10}$/.test(place) ? place : '1',
  }
}

export function discoverHref(state: Partial<DiscoverState>): string {
  // an undefined field means "default", it must not overwrite one
  const given = Object.fromEntries(Object.entries(state).filter(([, v]) => v !== undefined)) as Partial<DiscoverState>
  const merged = { ...parseDiscover({}), ...given }
  // a source from another platform (the person switched platform) falls back to this platform's default
  const full = { ...merged, source: isDiscoverSource(merged.platform, merged.source) ? merged.source : DEFAULT_SOURCE[merged.platform] }
  const query = new URLSearchParams()
  if (full.tab !== 'trending') query.set('tab', full.tab)
  if (full.tab === 'trending') {
    query.set('p', full.platform)
    if (full.source !== DEFAULT_SOURCE[full.platform]) query.set('s', full.source)
    if (full.region !== DEFAULT_REGION) query.set('r', full.region)
    if (full.place !== '1') query.set('place', full.place)
  }
  const text = query.toString()
  return text ? `/dashboard/discover?${text}` : '/dashboard/discover'
}

export const defaultSource = (platform: PlatformId): string => DEFAULT_SOURCE[platform]

// ---- links between pages ---------------------------------------------------------------------------------

export const contentHref = (url: string) => `/dashboard/content?url=${encodeURIComponent(url)}`
export const downloadHref = (url: string) => `/dashboard/downloads?url=${encodeURIComponent(url)}`
export const composeHref = (source: string) => `/dashboard/compose?source=${encodeURIComponent(source)}`
export const creatorHref = (c: { url?: string | null; platform: PlatformId; username?: string | null }) =>
  c.url
    ? `/dashboard/creator?url=${encodeURIComponent(c.url)}`
    : c.username
      ? `/dashboard/creator?platform=${c.platform}&user=${encodeURIComponent(c.username)}`
      : '/dashboard/search'
