import 'server-only'
import type { DailyPoint } from '@/components/overview/performance-chart'
import { safeHref } from '@/lib/safe'
import type { Zernio } from '@/lib/zernio/api'

/**
 * Zernio's analytics, reduced to what the Analytics page shows. They come from an add-on on Zernio's side, so each
 * loader is its own section on the page: when one can't load, the others still show. Anything missing or odd is
 * dropped or counted as zero, never thrown on.
 */

export const RANGES = [7, 30, 90] as const
export type Range = (typeof RANGES)[number]
export const parseRange = (v: unknown): Range => (RANGES.find((r) => String(r) === v) ?? 30) as Range

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const str = (v: unknown, max = 500): string | null => (typeof v === 'string' && v.trim() ? v.slice(0, max) : null)
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const day = (d: Date) => d.toISOString().slice(0, 10)
const ZERNIO_ID = /^[A-Za-z0-9_-]{6,64}$/

type Window = { from: Date; to: Date; fromDate: string; toDate: string }
/** The last `days` days, today included (UTC days, like Zernio's). */
export function windowOf(days: number, now = new Date()): Window {
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const from = new Date(to.getTime() - (days - 1) * 86_400_000)
  return { from, to, fromDate: day(from), toDate: day(to) }
}

// ---------------------------------------------------------------- the numbers over time

export type Totals = { impressions: number; reach: number; engagement: number; likes: number; comments: number; shares: number; saves: number; posts: number }
export type Overview = { daily: DailyPoint[]; totals: Totals; engagementRate: number | null }

export async function loadOverview(zernio: Zernio, opts: { days: number; accountId?: string }, now = new Date()): Promise<Overview> {
  const w = windowOf(opts.days, now)
  const res = (
    await zernio.analytics.getDailyMetrics({ query: { fromDate: w.fromDate, toDate: w.toDate, ...(opts.accountId ? { accountId: opts.accountId } : {}) } })
  ).data as { dailyData?: unknown[] } | undefined

  const byDay = new Map<string, Totals>()
  for (const raw of res?.dailyData ?? []) {
    const row = rec(raw)
    if (typeof row.date !== 'string' || Number.isNaN(Date.parse(row.date))) continue
    const m = rec(row.metrics)
    const likes = num(m.likes)
    const comments = num(m.comments)
    const shares = num(m.shares)
    const saves = num(m.saves)
    byDay.set(row.date.slice(0, 10), { impressions: num(m.impressions), reach: num(m.reach), engagement: likes + comments + shares + saves, likes, comments, shares, saves, posts: num(row.postCount) })
  }

  const daily: DailyPoint[] = []
  const totals: Totals = { impressions: 0, reach: 0, engagement: 0, likes: 0, comments: 0, shares: 0, saves: 0, posts: 0 }
  for (let t = w.from.getTime(); t <= w.to.getTime(); t += 86_400_000) {
    const date = day(new Date(t))
    const d = byDay.get(date)
    daily.push({ date, impressions: d?.impressions ?? 0, reach: d?.reach ?? 0, engagement: d?.engagement ?? 0 })
    if (d) for (const key of Object.keys(totals) as (keyof Totals)[]) totals[key] += d[key]
  }
  const base = totals.reach > 0 ? totals.reach : totals.impressions
  return { daily, totals, engagementRate: base > 0 ? (totals.engagement / base) * 100 : null }
}

// ---------------------------------------------------------------- the best posts

export type PostNumbers = { impressions: number; reach: number; views: number; likes: number; comments: number; shares: number; saves: number; clicks: number }
export type TopPost = {
  key: string
  /** Zernio's id for the post, when it was made through Zernio (so Rello has a page for it) */
  postId: string | null
  text: string | null
  platform: string
  at: string | null
  url: string | null
  thumbnail: string | null
  numbers: PostNumbers
  engagement: number
}

export async function loadTopPosts(zernio: Zernio, opts: { days: number; accountId?: string; limit?: number }, now = new Date()): Promise<TopPost[]> {
  const w = windowOf(opts.days, now)
  const res = (
    await zernio.analytics.getAnalytics({
      query: { fromDate: w.fromDate, toDate: w.toDate, sortBy: 'engagement', order: 'desc', limit: opts.limit ?? 8, view: 'summary', ...(opts.accountId ? { accountId: opts.accountId } : {}) },
    })
  ).data as { posts?: unknown[] } | undefined
  return (res?.posts ?? []).flatMap((raw, index): TopPost[] => {
    const p = rec(raw)
    const platform = str(p.platform, 30)
    if (!platform) return []
    const a = rec(p.analytics)
    const numbers: PostNumbers = { impressions: num(a.impressions), reach: num(a.reach), views: num(a.views), likes: num(a.likes), comments: num(a.comments), shares: num(a.shares), saves: num(a.saves), clicks: num(a.clicks) }
    const late = str(p.latePostId, 100)
    const url = safeHref(p.platformPostUrl)
    const thumb = safeHref(p.thumbnailUrl)
    return [
      {
        key: str(p._id, 100) ?? `post-${index}`,
        postId: late && ZERNIO_ID.test(late) ? late : null,
        text: str(p.content, 300),
        platform,
        at: typeof p.publishedAt === 'string' && !Number.isNaN(Date.parse(p.publishedAt)) ? p.publishedAt : null,
        url: url?.startsWith('https://') ? url : null,
        thumbnail: thumb?.startsWith('https://') ? thumb : null,
        numbers,
        engagement: numbers.likes + numbers.comments + numbers.shares + numbers.saves,
      },
    ]
  })
}

// ---------------------------------------------------------------- when to post, how often

export type BestSlot = { dayOfWeek: number; hour: number; engagement: number; posts: number }

/** The strongest day-and-hour slots (day 0 = Monday, hours in UTC, as Zernio reports them), best first. */
export async function loadBestSlots(zernio: Zernio, opts: { accountId?: string; limit?: number }): Promise<BestSlot[]> {
  const res = (await zernio.analytics.getBestTimeToPost({ query: opts.accountId ? { accountId: opts.accountId } : {} })).data as { slots?: unknown[] } | undefined
  return (res?.slots ?? [])
    .flatMap((raw): BestSlot[] => {
      const s = rec(raw)
      const d = s.day_of_week
      const h = s.hour
      if (typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > 6 || typeof h !== 'number' || !Number.isInteger(h) || h < 0 || h > 23) return []
      return [{ dayOfWeek: d, hour: h, engagement: num(s.avg_engagement), posts: num(s.post_count) }]
    })
    .sort((a, b) => b.engagement - a.engagement)
    .slice(0, opts.limit ?? 5)
}

export type Frequency = { platform: string; perWeek: number; engagementRate: number; avgEngagement: number; weeks: number }

/** For each platform, how many posts a week were made at each rhythm and how they did (Zernio reports one row per rhythm). */
export async function loadFrequency(zernio: Zernio, opts: { accountId?: string }): Promise<Frequency[]> {
  const res = (await zernio.analytics.getPostingFrequency({ query: opts.accountId ? { accountId: opts.accountId } : {} })).data as { frequency?: unknown[] } | undefined
  return (res?.frequency ?? []).flatMap((raw): Frequency[] => {
    const f = rec(raw)
    const platform = str(f.platform, 30)
    if (!platform) return []
    return [{ platform, perWeek: num(f.posts_per_week), engagementRate: num(f.avg_engagement_rate), avgEngagement: num(f.avg_engagement), weeks: num(f.weeks_count) }]
  })
}
