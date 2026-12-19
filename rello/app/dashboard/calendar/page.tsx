import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { CalendarView } from '@/components/calendar/calendar-view'
import { QueueEditor } from '@/components/calendar/queue-editor'
import { PageTitle } from '@/components/page-title'
import { buttonClass } from '@/components/ui/button-styles'
import { ZernioProblemView } from '@/components/zernio/gate'
import { first } from '@/components/zernio/notice'
import { getSession } from '@/lib/auth/session'
import { loadMonth, loadQueue, monthKey, parseMonth, shiftMonth } from '@/lib/calendar/data'
import { loadZernio } from '@/lib/zernio/api'

export const metadata: Metadata = { title: 'Calendar' }

export default function CalendarPage({ searchParams }: PageProps<'/dashboard/calendar'>) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <PageTitle>Calendar</PageTitle>
          <p className="mt-1 text-sm text-muted">What is scheduled and what went out, by day. Click a date to write a post for it.</p>
        </div>
        <Link href="/dashboard/compose" className={buttonClass('secondary', 'md')}>New post</Link>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <CalendarLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

const MONTH_NAME = new Intl.DateTimeFormat('en', { timeZone: 'UTC', month: 'long', year: 'numeric' })

async function CalendarLoader({ searchParams }: { searchParams: PageProps<'/dashboard/calendar'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const now = new Date()
  const { year, month } = parseMonth(first((await searchParams).m), now)

  const loaded = await loadZernio(session.email, 'posts', async (zernio) => {
    const [posts, queue] = await Promise.all([
      loadMonth(zernio, year, month),
      // the queue is a nicety: the calendar still shows without it
      loadQueue(zernio).catch(() => ({ timezone: null, slots: [], nextSlots: [] })),
    ])
    return { posts, queue }
  })
  if (loaded.state === 'blocked') return <ZernioProblemView problem={loaded.problem} what="show your calendar" />
  const { posts, queue } = loaded.data

  const prev = shiftMonth(year, month, -1)
  const next = shiftMonth(year, month, 1)
  const here = parseMonth(undefined, now)
  const href = (m: { year: number; month: number }) => `/dashboard/calendar?m=${monthKey(m.year, m.month)}`

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{MONTH_NAME.format(new Date(Date.UTC(year, month - 1, 1)))}</h2>
        <nav aria-label="Month" className="flex items-center gap-2">
          <Link href={href(prev)} className={buttonClass('secondary', 'sm')} aria-label="Previous month">Previous</Link>
          {(year !== here.year || month !== here.month) && <Link href="/dashboard/calendar" className={buttonClass('secondary', 'sm')}>Today</Link>}
          <Link href={href(next)} className={buttonClass('secondary', 'sm')} aria-label="Next month">Next</Link>
        </nav>
      </div>
      <CalendarView year={year} month={month} posts={posts} slots={queue.slots} todayIso={now.toISOString()} />
      {posts.length >= 100 && <p className="text-sm text-muted">Showing the first 100 posts around this month.</p>}
      <QueueEditor slots={queue.slots} timezone={queue.timezone} />
    </>
  )
}
