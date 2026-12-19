import 'server-only'
import { loadZernio, section, withZernio, type Loaded, type Zernio, type ZernioProblem } from '@/lib/zernio/api'
import { listConnectedAccounts, type ConnectedAccount } from '@/lib/zernio/accounts'
import type { DailyPoint } from '@/components/overview/performance-chart'

/**
 * One account in full: its health, how its followers moved and how its posts performed over the last 30 days.
 * The numbers come from Zernio's analytics (an add-on on Zernio's side), so they are a section of their own:
 * when they can't load, the rest of the page still does.
 */

export const WINDOW_DAYS = 30

export type AccountMetrics = {
  daily: DailyPoint[]
  followers: { date: string; followers: number }[]
  totals: { impressions: number; reach: number; engagement: number; posts: number }
  /** engagement / reach (or / impressions when there is no reach); null with nothing to divide by */
  engagementRate: number | null
}

export type AccountHealth = { status: 'healthy' | 'warning' | 'error' | null; message: string | null }

export type AccountDetails = {
  account: ConnectedAccount
  health: AccountHealth | null
  metrics: { ok: true; data: AccountMetrics } | { ok: false; problem: ZernioProblem }
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const day = (d: Date) => d.toISOString().slice(0, 10)

type RawDaily = {
  dailyData?: { date?: string; postCount?: number; metrics?: Record<string, unknown> }[]
  totals?: Record<string, unknown>
}
type RawFollowers = { stats?: Record<string, { date?: string; followers?: number }[]> }
type RawHealth = { status?: string; message?: string; tokenStatus?: { message?: string; status?: string } }

/** Daily numbers into one point per day, none missing, oldest first. */
function dailyPoints(raw: RawDaily, from: Date, to: Date): { points: DailyPoint[]; posts: number } {
  const byDay = new Map<string, DailyPoint>()
  let posts = 0
  for (const row of raw.dailyData ?? []) {
    if (typeof row.date !== 'string') continue
    const date = row.date.slice(0, 10)
    const m = row.metrics ?? {}
    posts += num(row.postCount)
    byDay.set(date, {
      date,
      impressions: num(m.impressions),
      reach: num(m.reach),
      engagement: num(m.likes) + num(m.comments) + num(m.shares) + num(m.saves),
    })
  }
  const points: DailyPoint[] = []
  for (let t = from.getTime(); t <= to.getTime(); t += 86_400_000) {
    const date = day(new Date(t))
    points.push(byDay.get(date) ?? { date, impressions: 0, reach: 0, engagement: 0 })
  }
  return { points, posts }
}

async function loadMetrics(zernio: Zernio, accountId: string): Promise<AccountMetrics> {
  const to = new Date()
  const from = new Date(to.getTime() - (WINDOW_DAYS - 1) * 86_400_000)
  const query = { accountId, fromDate: day(from), toDate: day(to) }
  // the follower history is a nice-to-have: without it the rest still shows
  const followerHistory = async (): Promise<RawFollowers | undefined> => {
    try {
      const res = await zernio.accounts.getFollowerStats({ query: { accountIds: accountId, fromDate: day(from), toDate: day(to), granularity: 'daily' } })
      return res.data as RawFollowers | undefined
    } catch {
      return undefined
    }
  }
  const history = followerHistory()
  const daily = await zernio.analytics.getDailyMetrics({ query })
  const followers: RawFollowers | undefined = await history
  const { points, posts } = dailyPoints((daily.data as RawDaily | undefined) ?? {}, from, to)
  const totals = {
    impressions: points.reduce((s, p) => s + p.impressions, 0),
    reach: points.reduce((s, p) => s + p.reach, 0),
    engagement: points.reduce((s, p) => s + p.engagement, 0),
    posts,
  }
  const base = totals.reach > 0 ? totals.reach : totals.impressions
  const rows: { date?: string; followers?: number }[] = followers?.stats?.[accountId] ?? []
  const series = rows
    .flatMap((p) => (typeof p.date === 'string' && typeof p.followers === 'number' ? [{ date: p.date.slice(0, 10), followers: p.followers }] : []))
    .sort((a, b) => a.date.localeCompare(b.date))
  return { daily: points, followers: series, totals, engagementRate: base > 0 ? (totals.engagement / base) * 100 : null }
}

export async function loadAccountDetails(email: string, accountId: string): Promise<Loaded<AccountDetails | null>> {
  const listed = await loadZernio(email, 'accounts', listConnectedAccounts)
  if (listed.state === 'blocked') return listed
  const account = listed.data.accounts.find((a) => a.id === accountId)
  if (!account) return { state: 'ready', data: null }

  const [health, metrics] = await Promise.all([
    section(() =>
      withZernio(email, 'accounts', async (zernio) => {
        const h = (await zernio.accounts.getAccountHealth({ path: { accountId } })).data as RawHealth | undefined
        const status = h?.status === 'healthy' || h?.status === 'warning' || h?.status === 'error' ? h.status : null
        const message = typeof h?.tokenStatus?.message === 'string' ? h.tokenStatus.message : typeof h?.message === 'string' ? h.message : null
        return { status, message } satisfies AccountHealth
      }),
    ),
    section(() => withZernio(email, 'analytics', (zernio) => loadMetrics(zernio, accountId))),
  ])
  return {
    state: 'ready',
    data: {
      account,
      health: 'data' in health ? health.data : null,
      metrics: 'data' in metrics ? { ok: true, data: metrics.data } : { ok: false, problem: metrics.error },
    },
  }
}
