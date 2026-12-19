'use client'

import { Moon02Icon, Sun03Icon } from '@hugeicons/core-free-icons'
import { Icon } from '@/components/ui/icon'
import { type Theme, useTheme } from '@/lib/theme'

const CHOICES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'Same as my device' },
]

/** Light, dark, or whatever the device uses. The choice is kept in this browser only. */
export function ThemeChoice() {
  const theme = useTheme((s) => s.theme)
  const setTheme = useTheme((s) => s.setTheme)
  return (
    <div role="radiogroup" aria-label="Theme" className="flex flex-wrap gap-2">
      {CHOICES.map((c) => (
        <label
          key={c.id}
          className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm sm:min-h-9 ${theme === c.id ? 'bg-brand/15 font-semibold text-brand-text dark:bg-strong dark:text-white' : 'bg-subtle hover:bg-strong'}`}
        >
          <input type="radio" name="theme" className="sr-only" checked={theme === c.id} onChange={() => setTheme(c.id)} />
          {c.id !== 'system' && <Icon icon={c.id === 'dark' ? Moon02Icon : Sun03Icon} size={16} />}
          {c.label}
        </label>
      ))}
    </div>
  )
}
