'use client'

import { useSyncExternalStore } from 'react'

const noop = () => () => {}

function format(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso))
}

/**
 * A moment in the viewer's own timezone. The server doesn't know it, so the page it renders says UTC, and the
 * browser swaps in local time right after loading (useSyncExternalStore: no hydration mismatch).
 */
export function LocalTime({ iso }: { iso: string }) {
  const text = useSyncExternalStore(
    noop,
    () => format(iso),
    () => `${format(iso, 'UTC')} UTC`,
  )
  return <time dateTime={iso}>{text}</time>
}
