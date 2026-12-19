'use client'

import Link from 'next/link'
import { useSyncExternalStore } from 'react'
import { PlatformBadge } from '@/components/platform-badge'
import { statusText } from '@/components/posts/status-chip'
import type { QueueSlot } from '@/lib/calendar/data'
import type { CalendarPost } from '@/lib/calendar/data'
import type { PostStatus } from '@/lib/posts/data'

/**
 * A month as a grid (a list of days on phones). Which day a post falls on depends on the viewer's timezone, which
 * the server doesn't know: the page first renders in UTC and the browser swaps in its own right after loading
 * (useSyncExternalStore, so there is no hydration mismatch).
 */

const noop = () => () => {}
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
const serverZone = () => 'UTC'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const TONE: Partial<Record<PostStatus, string>> = {
  scheduled: 'bg-brand-soft text-brand-text',
  published: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  partial: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  failed: 'bg-red-500/10 text-red-700 dark:text-red-300',
}

const pad = (n: number) => String(n).padStart(2, '0')
const key = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

export function CalendarView({ year, month, posts, slots, todayIso }: { year: number; month: number; posts: CalendarPost[]; slots: QueueSlot[]; todayIso: string }) {
  const zone = useSyncExternalStore(noop, browserZone, serverZone)
  const dayOf = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const clock = new Intl.DateTimeFormat('en', { timeZone: zone, hour: 'numeric', minute: '2-digit' })
  const today = dayOf.format(new Date(todayIso))

  const byDay = new Map<string, CalendarPost[]>()
  for (const p of posts) {
    if (!p.when) continue
    const k = dayOf.format(new Date(p.when))
    byDay.set(k, [...(byDay.get(k) ?? []), p])
  }

  const first = new Date(Date.UTC(year, month - 1, 1))
  const lead = (first.getUTCDay() + 6) % 7 // blanks before the 1st, with Monday first
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)

  const slotsOn = (d: number) => {
    const weekday = new Date(Date.UTC(year, month - 1, d)).getUTCDay() // 0 = Sunday, as the queue counts
    return slots.filter((s) => s.dayOfWeek === weekday).map((s) => s.time).sort()
  }
  const future = (k: string) => k >= today

  const pill = (p: CalendarPost) => (
    <Link
      key={p.id}
      href={`/dashboard/posts/${encodeURIComponent(p.id)}`}
      className={`flex min-w-0 items-center gap-1 rounded px-1.5 py-1 text-xs ${TONE[p.status] ?? 'bg-subtle text-muted'} hover:opacity-80`}
      title={`${statusText(p.status)}: ${p.text}`}
    >
      <span className="flex shrink-0 -space-x-1">
        {p.platforms.slice(0, 2).map((pl) => (
          <PlatformBadge key={pl} platform={pl} size="sm" />
        ))}
      </span>
      <span className="shrink-0 tabular-nums">{p.when ? clock.format(new Date(p.when)) : ''}</span>
      <span className="truncate">{p.text || 'No text'}</span>
    </Link>
  )

  const days = Array.from({ length }, (_, i) => i + 1)
  const busyDays = days.filter((d) => (byDay.get(key(year, month, d)) ?? []).length > 0)

  return (
    <>
      {/* grid: tablets and up */}
      <div className="hidden overflow-hidden rounded-lg bg-surface sm:block">
        <div className="grid grid-cols-7 border-b border-strong text-center text-xs font-medium text-muted">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-2">{w}</div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => {
            if (d === null) return <div key={`b${i}`} className="min-h-28 border-r border-b border-strong/60 bg-subtle/30" />
            const k = key(year, month, d)
            const list = byDay.get(k) ?? []
            const queued = future(k) ? slotsOn(d) : []
            return (
              <div key={k} className={`min-h-28 min-w-0 space-y-1 border-r border-b border-strong/60 p-1.5 ${k === today ? 'bg-brand-soft/40' : ''}`}>
                <Link href={`/dashboard/compose?date=${k}`} className="inline-flex h-6 min-w-6 items-center justify-center rounded text-xs font-semibold hover:bg-subtle" aria-label={`Write a post for ${k}`}>
                  {d}
                </Link>
                {list.slice(0, 3).map(pill)}
                {list.length > 3 && <p className="px-1 text-xs text-muted">+{list.length - 3} more</p>}
                {queued.slice(0, list.length > 0 ? 1 : 2).map((t) => (
                  <p key={t} className="rounded border border-dashed border-strong px-1.5 py-0.5 text-[11px] text-muted">Queue {t}</p>
                ))}
              </div>
            )
          })}
        </div>
      </div>

      {/* list: phones */}
      <div className="space-y-2 sm:hidden">
        {busyDays.length === 0 && <p className="rounded-lg bg-surface p-4 text-sm text-muted">Nothing this month.</p>}
        {busyDays.map((d) => {
          const k = key(year, month, d)
          return (
            <section key={k} className="space-y-1 rounded-lg bg-surface p-3" aria-label={k}>
              <Link href={`/dashboard/compose?date=${k}`} className={`text-sm font-semibold ${k === today ? 'text-brand-text' : ''}`}>
                {new Intl.DateTimeFormat('en', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(Date.UTC(year, month - 1, d)))}
              </Link>
              {(byDay.get(k) ?? []).map(pill)}
            </section>
          )
        })}
      </div>
    </>
  )
}
