import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { AnalyticsView, type AnalyticsData } from '@/components/analytics/analytics-view'
import { PageTitle } from '@/components/page-title'
import { PlatformBadge } from '@/components/platform-badge'
import { ZernioProblemView } from '@/components/zernio/gate'
import { first } from '@/components/zernio/notice'
import { getSession } from '@/lib/auth/session'
import { loadBestSlots, loadFrequency, loadOverview, loadTopPosts, parseRange, RANGES } from '@/lib/analytics/data'
import { nextOccurrence } from '@/lib/publish/compose-data'
import { loadZernio, section, withZernio } from '@/lib/zernio/api'
import { listConnectedAccounts } from '@/lib/zernio/accounts'

export const metadata: Metadata = { title: 'Analytics' }

export default function AnalyticsPage({ searchParams }: PageProps<'/dashboard/analytics'>) {
  return (
    <div className="space-y-6">
      <div>
        <PageTitle>Analytics</PageTitle>
        <p className="mt-1 text-sm text-muted">How your posts are doing, from Zernio. The numbers for a single account are on its page in Accounts.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <AnalyticsLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

const href = (days: number, account?: string) => {
  const search = new URLSearchParams()
  if (days !== 30) search.set('range', String(days))
  if (account) search.set('account', account)
  const text = search.toString()
  return `/dashboard/analytics${text ? `?${text}` : ''}`
}

async function AnalyticsLoader({ searchParams }: { searchParams: PageProps<'/dashboard/analytics'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const query = await searchParams
  const days = parseRange(first(query.range))
  const wanted = first(query.account)

  // the accounts for the filter (a failure only hides the filter), and the headline numbers (a failure fills the page)
  const accountList = await section(() => withZernio(session.email, 'accounts', listConnectedAccounts))
  const accounts = 'data' in accountList ? accountList.data.accounts : []
  const accountId = accounts.find((a) => a.id === wanted)?.id

  const loaded = await loadZernio(session.email, 'analytics', (zernio) => loadOverview(zernio, { days, accountId }))
  if (loaded.state === 'blocked') return <ZernioProblemView problem={loaded.problem} what="show how your posts are doing" />

  const [top, slots, frequency] = await Promise.all([
    section(() => withZernio(session.email, 'analytics', (zernio) => loadTopPosts(zernio, { days, accountId }))),
    section(() => withZernio(session.email, 'analytics', async (zernio) => (await loadBestSlots(zernio, { accountId })).map((slot) => ({ slot, next: nextOccurrence(slot.dayOfWeek, slot.hour) })))),
    section(() => withZernio(session.email, 'analytics', (zernio) => loadFrequency(zernio, { accountId }))),
  ])

  const data: AnalyticsData = {
    days,
    overview: loaded.data,
    top,
    slots,
    frequency,
    ranges: RANGES.map((r) => ({ href: href(r, accountId), label: `${r} days`, active: r === days })),
    accounts: [
      { href: href(days), label: 'All accounts', active: !accountId },
      ...accounts
        .filter((a) => !a.disabled)
        .map((a) => ({
          href: href(days, a.id),
          label: (
            <span className="inline-flex items-center gap-2">
              <PlatformBadge platform={a.platform} size="sm" />
              <span className="max-w-32 truncate">{a.name}</span>
            </span>
          ),
          active: a.id === accountId,
        })),
    ],
  }
  return <AnalyticsView data={data} />
}
