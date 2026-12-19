import Link from 'next/link'
import type { ReactNode } from 'react'

export type TabItem = { href: string; label: ReactNode; active: boolean }

const active = 'bg-brand/15 font-semibold text-brand-text dark:bg-strong dark:text-white'
const idle = 'font-medium text-muted hover:text-ink'

/** A row of links that works like tabs: the address bar says which one is open, so it needs no script. */
export function LinkTabs({ tabs, label, className = '' }: { tabs: TabItem[]; label: string; className?: string }) {
  return (
    <nav aria-label={label} className={`inline-flex max-w-full gap-0.5 overflow-x-auto rounded-md bg-surface p-0.5 ${className}`}>
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.active ? 'page' : undefined}
          className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded px-3 text-sm whitespace-nowrap transition-colors sm:min-h-9 ${tab.active ? active : idle}`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}

/** Wrapping chips that are links (sources, categories). */
export function LinkChips({ chips, label }: { chips: TabItem[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <Link
          key={chip.href}
          href={chip.href}
          aria-current={chip.active ? 'page' : undefined}
          className={`inline-flex min-h-11 items-center rounded-md px-3 text-sm transition-colors sm:min-h-8 ${chip.active ? active : 'bg-surface font-medium text-ink hover:bg-subtle'}`}
        >
          {chip.label}
        </Link>
      ))}
    </nav>
  )
}
