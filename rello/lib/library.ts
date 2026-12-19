import 'server-only'
import { collections, type DownloadHistoryDoc, type SavedItemDoc, type SearchHistoryDoc } from '@/lib/db'
import { isPlatformId } from '@/lib/explore/types'
import { safeHref } from '@/lib/safe'

/**
 * What Rello remembers for a person: bookmarked posts, recent searches and recent downloads. Kept only in Rello's
 * own database (never sent anywhere), keyed by their email, and cleared from Settings. History is deleted after 90 days.
 */

const MAX_SEARCHES = 50
const MAX_DOWNLOADS = 50

// ---- saved posts ------------------------------------------------------------------------------------

export type SavedItem = Omit<SavedItemDoc, 'email'>

/** What the Save button sends: just enough to show the bookmark later. Every field is checked and bounded here. */
export type SaveInput = {
  url: string
  platform: string
  title: string | null
  text: string | null
  thumbnail: string | null
  author: string | null
  username: string | null
  avatar: string | null
  type: string
}

const cut = (value: string | null | undefined, max: number) => (typeof value === 'string' && value ? value.slice(0, max) : null)

/** Bookmarks a post. Saving it twice keeps one. Returns false when the link or platform isn't usable. */
export async function savePost(email: string, input: SaveInput): Promise<boolean> {
  const url = safeHref(input.url)
  if (!url || !isPlatformId(input.platform)) return false
  const { savedItems } = await collections()
  await savedItems.updateOne(
    { email, url },
    {
      $set: {
        platform: input.platform,
        snapshot: {
          title: cut(input.title, 300),
          text: cut(input.text, 500),
          thumbnail: safeHref(input.thumbnail) ?? null,
          author: cut(input.author, 100),
          username: cut(input.username, 100),
          avatar: safeHref(input.avatar) ?? null,
          type: cut(input.type, 20) ?? 'video',
        },
      },
      $setOnInsert: { created_at: new Date() },
    },
    { upsert: true },
  )
  return true
}

export async function unsavePost(email: string, url: string): Promise<void> {
  const { savedItems } = await collections()
  await savedItems.deleteOne({ email, url })
}

export async function listSaved(email: string, limit = 60): Promise<SavedItem[]> {
  const { savedItems } = await collections()
  const rows = await savedItems.find({ email }, { projection: { _id: 0, email: 0 } }).sort({ created_at: -1 }).limit(limit).toArray()
  return rows as SavedItem[]
}

/** Which of these links are already saved (for the Save buttons' state on a page of results). */
export async function savedUrls(email: string, urls: string[]): Promise<Set<string>> {
  const wanted = [...new Set(urls.filter(Boolean))].slice(0, 200)
  if (!wanted.length) return new Set()
  const { savedItems } = await collections()
  const rows = await savedItems.find({ email, url: { $in: wanted } }, { projection: { url: 1, _id: 0 } }).toArray()
  return new Set(rows.map((r) => r.url))
}

// ---- searches -----------------------------------------------------------------------------------------

export type SearchRecord = Pick<SearchHistoryDoc, 'platforms' | 'type' | 'q' | 'at'>

const searchKey = (type: string, platforms: string[], q: string) => `${type}|${[...platforms].sort().join(',')}|${q.toLowerCase()}`

export async function recordSearch(email: string, input: { platforms: string[]; type: string; q: string }): Promise<void> {
  const q = input.q.trim().slice(0, 200)
  const platforms = input.platforms.filter(isPlatformId)
  if (!q || !platforms.length) return
  const { searchHistory } = await collections()
  const at = new Date()
  await searchHistory.updateOne(
    { email, key: searchKey(input.type, platforms, q) },
    { $set: { platforms, type: input.type, q, at } },
    { upsert: true },
  )
  // keep the newest MAX_SEARCHES
  const stale = await searchHistory.find({ email }, { projection: { _id: 1 } }).sort({ at: -1 }).skip(MAX_SEARCHES).toArray()
  if (stale.length) await searchHistory.deleteMany({ _id: { $in: stale.map((s) => s._id) } })
}

export async function listSearches(email: string, limit = 12): Promise<SearchRecord[]> {
  const { searchHistory } = await collections()
  const rows = await searchHistory.find({ email }, { projection: { _id: 0, platforms: 1, type: 1, q: 1, at: 1 } }).sort({ at: -1 }).limit(limit).toArray()
  return rows as SearchRecord[]
}

// ---- downloads ----------------------------------------------------------------------------------------

export type DownloadRecord = Omit<DownloadHistoryDoc, 'email'>

export async function recordDownloadLookup(email: string, input: { url: string; platform: string; title: string | null; thumbnail: string | null }): Promise<void> {
  const url = safeHref(input.url)
  if (!url) return
  const { downloadHistory } = await collections()
  await downloadHistory.updateOne(
    { email, url },
    { $set: { platform: input.platform, title: input.title?.slice(0, 300) ?? null, thumbnail: safeHref(input.thumbnail) ?? null, at: new Date() } },
    { upsert: true },
  )
  const stale = await downloadHistory.find({ email }, { projection: { _id: 1 } }).sort({ at: -1 }).skip(MAX_DOWNLOADS).toArray()
  if (stale.length) await downloadHistory.deleteMany({ _id: { $in: stale.map((s) => s._id) } })
}

export async function listDownloads(email: string, limit = 12): Promise<DownloadRecord[]> {
  const { downloadHistory } = await collections()
  const rows = await downloadHistory.find({ email }, { projection: { _id: 0, email: 0 } }).sort({ at: -1 }).limit(limit).toArray()
  return rows as DownloadRecord[]
}

// ---- clearing (Settings) ------------------------------------------------------------------------------

export type Clearable = 'saved' | 'searches' | 'downloads'

export async function clearLibrary(email: string, what: Clearable[]): Promise<void> {
  const { savedItems, searchHistory, downloadHistory } = await collections()
  await Promise.all([
    what.includes('saved') ? savedItems.deleteMany({ email }) : null,
    what.includes('searches') ? searchHistory.deleteMany({ email }) : null,
    what.includes('downloads') ? downloadHistory.deleteMany({ email }) : null,
  ])
}
