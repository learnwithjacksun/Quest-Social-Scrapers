import { Analytics01Icon, ChartIncreaseIcon, File01Icon, UserGroupIcon, ViewIcon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { RemoteImg } from '@/components/explore/remote-img'
import { LinkChips, LinkTabs, type TabItem } from '@/components/explore/tabs'
import { formatCompact, formatInt, formatPercent } from '@/components/overview/format'
import { LocalTime } from '@/components/overview/local-time'
import { EmptyState, Panel } from '@/components/overview/panel'
import { PerformanceChart } from '@/components/overview/performance-chart'
import { StatCard } from '@/components/overview/stat-card'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/error-note'
import type { BestSlot, Frequency, Overview, Range, TopPost } from '@/lib/analytics/data'
import type { ZernioProblem } from '@/lib/zernio/api'
import { platformLabel } from '@/lib/zernio/platforms'

/** One part of the page: its data, or why it couldn't load (the other parts still show). */
export type Part<T> = { data: T } | { error: ZernioProblem }

export type AnalyticsData = {
  days: Range
  overview: Overview
  top: Part<TopPost[]>
  /** the next time each of the best slots comes round (ISO), best first */
  slots: Part<{ slot: BestSlot; next: string }[]>
  frequency: Part<Frequency[]>
  /** the controls, built by the page */
  ranges: TabItem[]
  accounts: TabItem[]
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const NUMBERS = [
  ['views', 'Views'],
  ['impressions', 'Impressions'],
  ['reach', 'Reach'],
  ['likes', 'Likes'],
  ['comments', 'Comments'],
  ['shares', 'Shares'],
  ['saves', 'Saves'],
  ['clicks', 'Clicks'],
] as const

function TopPostRow({ post }: { post: TopPost }) {
  const shown = NUMBERS.filter(([key]) => post.numbers[key] > 0).slice(0, 5)
  return (
    <li className="flex min-w-0 gap-3 py-3 first:pt-0 last:pb-0">
      <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-subtle">
        <RemoteImg src={post.thumbnail} className="h-full w-full object-cover" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <PlatformBadge platform={post.platform} size="sm" />
          {post.at && <LocalTime iso={post.at} />}
        </div>
        <p className="line-clamp-2 text-sm font-medium break-words">{post.text ?? 'Post without text'}</p>
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted tabular-nums">
          {shown.length === 0 ? 'No numbers yet' : shown.map(([key, label]) => <span key={key}>{formatCompact(post.numbers[key])} {label.toLowerCase()}</span>)}
        </p>
      </div>
      {post.postId ? (
        <Link href={`/dashboard/posts/${encodeURIComponent(post.postId)}`} className={buttonClass('secondary', 'sm', 'self-center')}>Details</Link>
      ) : post.url ? (
        <a href={post.url} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm', 'self-center')}>Open</a>
      ) : null}
    </li>
  )
}

function Frequencies({ rows }: { rows: Frequency[] }) {
  // Zernio reports one row per posting rhythm (posts a week) of each platform: show the strongest one of each
  const best = new Map<string, Frequency>()
  for (const row of rows) {
    const current = best.get(row.platform)
    if (!current || row.engagementRate > current.engagementRate) best.set(row.platform, row)
  }
  const list = [...best.values()]
  if (list.length === 0) return <EmptyState icon={ChartIncreaseIcon} title="Not enough posts yet" body="Once you have a few weeks of posts, this shows how often to post." />
  return (
    <ul className="divide-y divide-subtle">
      {list.map((row) => (
        <li key={row.platform} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
          <PlatformBadge platform={row.platform} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{platformLabel(row.platform)}</p>
            <p className="text-xs text-muted">Strongest over {formatInt(row.weeks)} {row.weeks === 1 ? 'week' : 'weeks'}</p>
          </div>
          <p className="text-right text-sm tabular-nums">
            <span className="font-semibold">{formatInt(row.perWeek)}</span> {row.perWeek === 1 ? 'post' : 'posts'} a week
            <span className="block text-xs text-muted">{formatPercent(row.engagementRate)} engagement</span>
          </p>
        </li>
      ))}
    </ul>
  )
}

export function AnalyticsView({ data }: { data: AnalyticsData }) {
  const { overview, days } = data
  const t = overview.totals
  const hasData = t.impressions + t.reach + t.engagement + t.posts > 0

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <LinkTabs label="Time range" tabs={data.ranges} />
        {data.accounts.length > 1 && <LinkChips label="Account" chips={data.accounts} />}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Impressions" icon={ViewIcon} value={formatCompact(t.impressions)} hint={`last ${days} days`} />
        <StatCard label="Reach" icon={UserGroupIcon} value={formatCompact(t.reach)} hint="people who saw your posts" />
        <StatCard label="Engagement" icon={ChartIncreaseIcon} value={formatCompact(t.engagement)} hint={overview.engagementRate === null ? 'likes, comments, shares, saves' : `${formatPercent(overview.engagementRate)} of reach`} />
        <StatCard label="Posts published" icon={File01Icon} value={formatInt(t.posts)} hint={`last ${days} days`} />
      </div>

      {!hasData && <p className="rounded-md bg-subtle px-3 py-2 text-sm text-muted">No numbers for this period yet. Zernio fills them in some time after a post goes out.</p>}

      <PerformanceChart daily={overview.daily} days={days} />

      {hasData && (
        <Card className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4 sm:p-5">
          {([['Likes', t.likes], ['Comments', t.comments], ['Shares', t.shares], ['Saves', t.saves]] as const).map(([label, value]) => (
            <div key={label}>
              <p className="text-xl font-semibold tabular-nums">{formatCompact(value)}</p>
              <p className="text-xs text-muted">{label}</p>
            </div>
          ))}
        </Card>
      )}

      <Panel title="Top posts" subtitle={`By engagement, last ${days} days`}>
        {'error' in data.top ? (
          <ErrorNote message={data.top.error.message} />
        ) : data.top.data.length === 0 ? (
          <EmptyState icon={Analytics01Icon} title="No posts to rank yet" body="Your best posts show up here once they have numbers." />
        ) : (
          <ul className="divide-y divide-subtle">
            {data.top.data.map((post) => <TopPostRow key={post.key} post={post} />)}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Best times to post" subtitle="When your audience engages most">
          {'error' in data.slots ? (
            <ErrorNote message={data.slots.error.message} />
          ) : data.slots.data.length === 0 ? (
            <EmptyState icon={Analytics01Icon} title="Not enough data yet" body="Zernio needs a few posts before it can suggest times." />
          ) : (
            <ul className="divide-y divide-subtle">
              {data.slots.data.map(({ slot, next }) => (
                <li key={`${slot.dayOfWeek}-${slot.hour}`} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-sm">
                  <span className="font-medium">{DAYS[slot.dayOfWeek]}s</span>
                  <span className="text-muted">next: <LocalTime iso={next} /></span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="How often to post" subtitle="The rhythm that worked best on each platform">
          {'error' in data.frequency ? <ErrorNote message={data.frequency.error.message} /> : <Frequencies rows={data.frequency.data} />}
        </Panel>
      </div>
    </div>
  )
}
