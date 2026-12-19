'use client'

import { useRouter } from 'next/navigation'
import { useState, useSyncExternalStore, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { saveQueue } from '@/lib/calendar/actions'
import type { QueueSlot } from '@/lib/calendar/data'

/** The weekly queue: "post at these times" slots. A post sent to the queue takes the next free one. */

const DAYS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 0, label: 'Sunday' },
]

const noop = () => () => {}
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
const serverZone = () => ''

type Row = QueueSlot & { id: number }

export function QueueEditor({ slots, timezone }: { slots: QueueSlot[]; timezone: string | null }) {
  const router = useRouter()
  const zone = useSyncExternalStore(noop, browserZone, serverZone)
  const [rows, setRows] = useState<Row[]>(() => slots.map((s, i) => ({ ...s, id: i })))
  const [nextId, setNextId] = useState(slots.length)
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [pending, start] = useTransition()
  const useZone = timezone ?? zone

  const change = (id: number, patch: Partial<QueueSlot>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const add = () => {
    setRows((all) => [...all, { id: nextId, dayOfWeek: 1, time: '09:00' }])
    setNextId(nextId + 1)
  }

  const save = () => {
    setMessage(null)
    start(async () => {
      const result = await saveQueue({ timezone: useZone || 'UTC', slots: rows.map(({ dayOfWeek, time }) => ({ dayOfWeek, time })) })
      if (result.ok) {
        setMessage({ tone: 'good', text: 'Queue saved.' })
        router.refresh()
      } else {
        setMessage({ tone: 'bad', text: result.error })
      }
    })
  }

  return (
    <section className="space-y-4 rounded-lg bg-surface p-4 sm:p-5" aria-labelledby="queue-title">
      <div>
        <h2 id="queue-title" className="text-base font-semibold">Your queue</h2>
        <p className="mt-1 text-sm text-muted">
          Pick the times you like to post. “Add to queue” in Compose then takes the next free one{useZone ? ` (times are in ${useZone})` : ''}.
        </p>
      </div>

      {rows.length === 0 && <p className="text-sm text-muted">No times yet.</p>}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Day"
              value={r.dayOfWeek}
              onChange={(e) => change(r.id, { dayOfWeek: Number(e.target.value) })}
              className="w-auto! min-w-36"
            >
              {DAYS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </Select>
            <input
              aria-label="Time"
              type="time"
              value={r.time}
              onChange={(e) => change(r.id, { time: e.target.value })}
              className={`${inputClass} w-auto!`}
            />
            <Button variant="ghost" size="sm" onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))} aria-label={`Remove ${DAYS.find((d) => d.value === r.dayOfWeek)?.label} ${r.time}`}>
              Remove
            </Button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={add} disabled={rows.length >= 42}>Add a time</Button>
        <Button size="sm" onClick={save} busy={pending} disabled={rows.some((r) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time))}>Save queue</Button>
        {message && (
          <p role={message.tone === 'bad' ? 'alert' : 'status'} className={`text-sm ${message.tone === 'good' ? 'text-brand-text' : 'text-red-700 dark:text-red-300'}`}>
            {message.text}
          </p>
        )}
      </div>
    </section>
  )
}
