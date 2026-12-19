import 'server-only'
import { getMedia } from '@/lib/explore/media'
import { safeHref } from '@/lib/safe'
import { section, withZernio } from '@/lib/zernio/api'
import { defaultProfileId } from '@/lib/zernio/profile'
import type { ConnectedAccount } from '@/lib/zernio/accounts'
import type { MediaList } from '@/lib/explore/types'

/** Everything the Compose page needs before it can draw its form. Each extra is optional: when it can't load, Compose still works. */

export type EditingPost = {
  id: string
  status: string
  caption: string
  custom: Record<string, string>
  accountIds: string[]
  media: { type: 'image' | 'video'; url: string }[]
  scheduledFor?: string
  timezone?: string
}

export type ComposeSource = { url: string; media: MediaList } | { url: string; error: string }

export type ComposeData = {
  accounts: ConnectedAccount[]
  preselect: string[]
  editing: EditingPost | null
  source: ComposeSource | null
  /** the best times to post (ISO, the next time each comes round), best first; null when Zernio can't say */
  bestTimes: string[] | null
  /** when the next queued post would go out; null with no queue set up */
  nextSlot: string | null
}

export type ComposeParams = { source?: string; edit?: string; account?: string; date?: string }

type RawPost = {
  post?: {
    _id?: string
    status?: string
    content?: string | null
    title?: string | null
    scheduledFor?: string
    timezone?: string
    mediaItems?: { type?: string; url?: string }[]
    platforms?: { platform?: string; accountId?: string | { _id?: string }; customContent?: string | null }[]
  }
}

const ID = /^[A-Za-z0-9_-]{6,64}$/
const EDITABLE = ['draft', 'scheduled', 'failed']

async function loadEditing(email: string, postId: string): Promise<EditingPost | null> {
  if (!ID.test(postId)) return null
  const res = await withZernio(email, 'posts', async (zernio) => (await zernio.posts.getPost({ path: { postId } })).data as RawPost | undefined)
  const post = res?.post
  if (!post?._id || !post.status || !EDITABLE.includes(post.status)) return null
  const accountIds: string[] = []
  const custom: Record<string, string> = {}
  for (const t of post.platforms ?? []) {
    const id = typeof t.accountId === 'string' ? t.accountId : t.accountId?._id
    if (!id) continue
    accountIds.push(id)
    if (t.customContent) custom[id] = t.customContent
  }
  return {
    id: post._id,
    status: post.status,
    caption: post.content ?? '',
    custom,
    accountIds,
    media: (post.mediaItems ?? []).flatMap((m) => (m.url?.startsWith('https://') && (m.type === 'image' || m.type === 'video') ? [{ type: m.type, url: m.url }] : [])),
    scheduledFor: post.scheduledFor,
    timezone: post.timezone,
  }
}

/** The next time a weekday (0 = Monday) and hour (UTC) come round, as an ISO time. */
export function nextOccurrence(dayOfWeek: number, hour: number, from = new Date()): string {
  const target = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), hour))
  const today = (from.getUTCDay() + 6) % 7
  target.setUTCDate(target.getUTCDate() + ((dayOfWeek - today + 7) % 7))
  if (target.getTime() <= from.getTime() + 5 * 60_000) target.setUTCDate(target.getUTCDate() + 7)
  return target.toISOString()
}

async function loadBestTimes(email: string): Promise<string[]> {
  const res = await withZernio(
    email,
    'analytics',
    async (zernio) => (await zernio.analytics.getBestTimeToPost({ query: {} })).data as { slots?: { day_of_week?: number; hour?: number; avg_engagement?: number }[] } | undefined,
  )
  const slots = (res?.slots ?? [])
    .filter((s): s is { day_of_week: number; hour: number; avg_engagement?: number } => Number.isInteger(s.day_of_week) && Number.isInteger(s.hour))
    .sort((a, b) => (b.avg_engagement ?? 0) - (a.avg_engagement ?? 0))
    .slice(0, 3)
  return slots.map((s) => nextOccurrence(s.day_of_week, s.hour)).sort()
}

async function loadNextSlot(email: string): Promise<string | null> {
  return withZernio(email, 'posts', async (zernio) => {
    const profileId = await defaultProfileId(zernio)
    const res = (await zernio.queue.getNextQueueSlot({ query: { profileId } })).data as { nextSlot?: string } | undefined
    return typeof res?.nextSlot === 'string' ? res.nextSlot : null
  })
}

export async function loadComposeData(email: string, params: ComposeParams, accounts: ConnectedAccount[]): Promise<ComposeData> {
  const sourceUrl = safeHref(params.source)
  const [editing, source, best, next] = await Promise.all([
    params.edit ? section(() => loadEditing(email, params.edit!)) : null,
    sourceUrl ? getMedia(email, sourceUrl) : null,
    section(() => loadBestTimes(email)),
    section(() => loadNextSlot(email)),
  ])

  const usable = accounts.filter((a) => !a.needsReconnect && !a.disabled).map((a) => a.id)
  const wanted = params.account && ID.test(params.account) && usable.includes(params.account) ? [params.account] : usable.length === 1 ? usable : []
  const edited = editing && 'data' in editing ? editing.data : null

  return {
    accounts,
    preselect: edited ? edited.accountIds.filter((id) => usable.includes(id)) : wanted,
    editing: edited,
    source: source && sourceUrl ? (source.ok ? { url: sourceUrl, media: source.media } : { url: sourceUrl, error: source.error }) : null,
    bestTimes: best && 'data' in best ? best.data : null,
    nextSlot: next && 'data' in next ? next.data : null,
  }
}
