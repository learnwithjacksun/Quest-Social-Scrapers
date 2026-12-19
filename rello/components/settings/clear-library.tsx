'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { clearMyLibrary } from '@/lib/explore/actions'

const ROWS = [
  { id: 'saved', title: 'Saved posts', body: 'Posts you bookmarked from Search and Discover.' },
  { id: 'searches', title: 'Search history', body: 'What you searched for. Kept for 90 days anyway.' },
  { id: 'downloads', title: 'Download history', body: 'Links you looked up on Downloads. Kept for 90 days anyway.' },
] as const

type Id = (typeof ROWS)[number]['id']

/** One row per thing Rello remembers, each with a "Clear" that asks once. */
export function ClearLibrary() {
  const [asking, setAsking] = useState<Id | null>(null)
  const [done, setDone] = useState<Id[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function clear(id: Id) {
    setError(null)
    start(async () => {
      try {
        const result = await clearMyLibrary([id])
        if (!result.ok) return setError(result.error ?? 'That didn’t work. Try again in a minute.')
        setDone((list) => [...list, id])
        setAsking(null)
      } catch {
        setError('That didn’t go through. Check your connection and try again.')
      }
    })
  }

  return (
    <div className="space-y-1">
      <ul className="divide-y divide-subtle">
        {ROWS.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{row.title}</p>
              <p className="text-xs text-muted">{row.body}</p>
            </div>
            {asking === row.id ? (
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted">Clear it?</span>
                <Button variant="danger" size="sm" busy={pending} onClick={() => clear(row.id)}>Clear</Button>
                <Button variant="ghost" size="sm" disabled={pending} onClick={() => setAsking(null)}>Keep</Button>
              </span>
            ) : done.includes(row.id) ? (
              <span role="status" className="text-sm text-muted">Cleared.</span>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setAsking(row.id)}>Clear</Button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    </div>
  )
}
