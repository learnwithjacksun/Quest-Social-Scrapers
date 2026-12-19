import { PLATFORM_IDS, PLATFORM_LABELS, type PlatformId } from '@/lib/explore/types'

/**
 * What can be searched, and where. One table drives the Search wizard (which choices are enabled, why a
 * disabled one is disabled), the validation of the address-bar parameters, and the search code itself.
 * No 'server-only': the wizard (client) reads it too.
 */

export type SearchType = 'keyword' | 'people' | 'profile' | 'hashtag' | 'link'

export type SearchTypeInfo = {
  id: SearchType
  label: string
  /** one line under the choice */
  blurb: string
  placeholder: string
  /** the platforms that can do it */
  platforms: readonly PlatformId[]
}

const NO_X = ['tiktok', 'youtube', 'instagram', 'threads'] as const satisfies readonly PlatformId[]

export const SEARCH_TYPES: readonly SearchTypeInfo[] = [
  {
    id: 'keyword',
    label: 'Keywords',
    blurb: 'Posts about a topic or a name, like nasa or elon.',
    placeholder: 'Search for a topic, e.g. nasa',
    platforms: NO_X,
  },
  {
    id: 'people',
    label: 'People & channels',
    blurb: 'Find creators by name.',
    placeholder: 'Search for a creator, e.g. nasa',
    platforms: ['tiktok', 'youtube', 'threads'],
  },
  {
    id: 'profile',
    label: 'A profile',
    blurb: 'Open one account by its @username.',
    placeholder: '@username',
    platforms: PLATFORM_IDS,
  },
  {
    id: 'hashtag',
    label: 'Hashtag',
    blurb: 'Posts under a hashtag.',
    placeholder: '#hashtag',
    platforms: NO_X,
  },
  {
    id: 'link',
    label: 'A link',
    blurb: 'Paste a post or profile link.',
    placeholder: 'Paste a link to a post or profile',
    platforms: PLATFORM_IDS,
  },
]

export const isSearchType = (value: unknown): value is SearchType =>
  typeof value === 'string' && SEARCH_TYPES.some((t) => t.id === value)

export const searchTypeInfo = (type: SearchType): SearchTypeInfo => SEARCH_TYPES.find((t) => t.id === type)!

/** The platforms from the list that can do `type`. */
export const platformsFor = (type: SearchType, selected: readonly PlatformId[]): PlatformId[] => {
  const ok = searchTypeInfo(type).platforms
  return selected.filter((p) => ok.includes(p))
}

/** The chosen platforms that can't do `type` (they are skipped, and the wizard says so). */
export const skippedFor = (type: SearchType, selected: readonly PlatformId[]): PlatformId[] => {
  const ok = searchTypeInfo(type).platforms
  return selected.filter((p) => !ok.includes(p))
}

/** A type is usable when at least one chosen platform supports it. */
export const typeEnabled = (type: SearchType, selected: readonly PlatformId[]): boolean =>
  platformsFor(type, selected).length > 0

const names = (list: readonly PlatformId[]) => list.map((p) => PLATFORM_LABELS[p]).join(', ')

/** Why a platform can't do a type, in words for the person. */
export function unsupportedReason(type: SearchType, platforms: readonly PlatformId[]): string {
  if (platforms.length === 0) return 'Pick a platform first.'
  if (platforms.includes('twitter') && (type === 'keyword' || type === 'hashtag')) {
    return 'X only lets signed-in people search, so Rello can’t search it. You can still open a profile or paste a link.'
  }
  return `${names(platforms)} can’t do this one.`
}

/** Why a type is unavailable for the current choice (undefined when it is available). */
export const typeDisabledReason = (type: SearchType, selected: readonly PlatformId[]): string | undefined =>
  typeEnabled(type, selected) ? undefined : unsupportedReason(type, selected)

// ---- what to browse in Discover -------------------------------------------------------------------

/** TikTok's explore categories (the /feed/explore `category` values) */
export const TIKTOK_CATEGORIES = [
  ['all', 'All'], ['singing-dancing', 'Singing & Dancing'], ['comedy', 'Comedy'], ['sports', 'Sports'],
  ['anime-comics', 'Anime & Comics'], ['relationship', 'Relationship'], ['shows', 'Shows'], ['lipsync', 'Lipsync'],
  ['daily-life', 'Daily Life'], ['beauty-care', 'Beauty Care'], ['games', 'Games'], ['society', 'Society'],
  ['outfit', 'Outfit'], ['cars', 'Cars'], ['food', 'Food'], ['animals', 'Animals'], ['family', 'Family'],
  ['drama', 'Drama'], ['fitness-health', 'Fitness & Health'], ['education', 'Education'], ['technology', 'Technology'],
] as const

/** YouTube's Explore destinations (the /explore `feed` values) */
export const YOUTUBE_FEEDS = [
  ['news', 'News'], ['live', 'Live'], ['sports', 'Sports'], ['learning', 'Learning'],
  ['gaming', 'Gaming'], ['movies', 'Movies'], ['shopping', 'Shopping'],
] as const

/** Where Discover can look, per platform. `region` platforms take a 2-letter country. */
export type DiscoverSource = { id: string; label: string }
export const DISCOVER_SOURCES: Record<PlatformId, readonly DiscoverSource[]> = {
  tiktok: [{ id: 'trending', label: 'Trending' }, ...TIKTOK_CATEGORIES.slice(1).map(([id, label]) => ({ id, label }))],
  youtube: [{ id: 'charts', label: 'Top videos' }, ...YOUTUBE_FEEDS.map(([id, label]) => ({ id, label }))],
  instagram: [{ id: 'trending', label: 'Trending searches' }],
  threads: [{ id: 'feed', label: 'For you' }],
  twitter: [{ id: 'trends', label: 'Trends' }],
}

export const isDiscoverSource = (platform: PlatformId, source: unknown): source is string =>
  typeof source === 'string' && DISCOVER_SOURCES[platform].some((s) => s.id === source)

/** Countries Discover can look at (TikTok, YouTube and Threads take a 2-letter country; X takes its own place list). */
export const REGIONS = [
  ['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['AU', 'Australia'], ['NG', 'Nigeria'],
  ['GH', 'Ghana'], ['KE', 'Kenya'], ['ZA', 'South Africa'], ['IN', 'India'], ['BR', 'Brazil'], ['MX', 'Mexico'],
  ['DE', 'Germany'], ['FR', 'France'], ['ES', 'Spain'], ['JP', 'Japan'], ['KR', 'South Korea'],
] as const

export const DEFAULT_REGION = 'US'

export const isRegion = (value: unknown): value is (typeof REGIONS)[number][0] =>
  typeof value === 'string' && REGIONS.some(([code]) => code === value)

/** Platforms whose Discover sources depend on a country. */
export const HAS_REGION: Record<PlatformId, boolean> = {
  tiktok: true, youtube: true, threads: true, instagram: false, twitter: false,
}
