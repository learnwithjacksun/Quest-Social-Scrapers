import 'server-only'
import { listPostRows, type PostRow } from '@/lib/posts/data'
import { defaultProfileId } from '@/lib/zernio/profile'
import type { Zernio } from '@/lib/zernio/api'

/** A month of posts, and the weekly queue times, for the Calendar page. */

export type QueueSlot = { dayOfWeek: number; time: string }
export type Queue = { timezone: string | null; slots: QueueSlot[]; nextSlots: string[] }

export type CalendarPost = Pick<PostRow, 'id' | 'text' | 'status' | 'when'> & { platforms: string[] }

const day = (d: Date) => d.toISOString().slice(0, 10)

/** "2026-12" -> its year and month, or this month when it isn't one. */
export function parseMonth(value: string | undefined, now = new Date()): { year: number; month: number } {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? '')
  if (m) {
    const year = Number(m[1])
    const month = Number(m[2])
    if (year >= 2020 && year <= 2100 && month >= 1 && month <= 12) return { year, month }
  }
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 }
}

export const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`

export function shiftMonth(year: number, month: number, by: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month - 1 + by, 1))
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 }
}

/** The month's posts, a day either side (the viewer's own timezone decides which day a post lands on). Drafts have no day, so they are left out. */
export async function loadMonth(zernio: Zernio, year: number, month: number): Promise<CalendarPost[]> {
  const first = new Date(Date.UTC(year, month - 1, 1))
  const last = new Date(Date.UTC(year, month, 0))
  const page = await listPostRows(zernio, {
    from: day(new Date(first.getTime() - 86_400_000)),
    to: day(new Date(last.getTime() + 86_400_000)),
    page: 1,
    limit: 100,
    sort: 'scheduled-asc',
  })
  return page.posts.flatMap((p) => (p.when ? [{ id: p.id, text: p.text, status: p.status, when: p.when, platforms: [...new Set(p.targets.map((t) => t.platform))] }] : []))
}

type RawQueue = { exists?: boolean; schedule?: { timezone?: string; slots?: { dayOfWeek?: number; time?: string }[] }; nextSlots?: string[] }

export async function loadQueue(zernio: Zernio): Promise<Queue> {
  const profileId = await defaultProfileId(zernio)
  const res = (await zernio.queue.listQueueSlots({ query: { profileId } })).data as RawQueue | undefined
  const slots = (res?.schedule?.slots ?? []).flatMap((s): QueueSlot[] =>
    Number.isInteger(s.dayOfWeek) && s.dayOfWeek! >= 0 && s.dayOfWeek! <= 6 && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time ?? '') ? [{ dayOfWeek: s.dayOfWeek!, time: s.time! }] : [],
  )
  return { timezone: res?.schedule?.timezone ?? null, slots, nextSlots: (res?.nextSlots ?? []).filter((s) => typeof s === 'string').slice(0, 5) }
}
