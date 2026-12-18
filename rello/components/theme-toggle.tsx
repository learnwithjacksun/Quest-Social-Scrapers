'use client'

import { Moon02Icon, Sun03Icon } from '@hugeicons/core-free-icons'
import { useSyncExternalStore } from 'react'
import { Icon } from '@/components/ui/icon'
import { useTheme } from '@/lib/theme'

/** Whether the page is dark right now (a saved choice, or the system's): the .dark class is the truth. */
function useIsDark() {
  return useSyncExternalStore(
    (changed) => {
      const observer = new MutationObserver(changed)
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
      return () => observer.disconnect()
    },
    () => document.documentElement.classList.contains('dark'),
    () => false, // the server can't know; React switches to the real answer right after hydrating
  )
}

/**
 * Switches between light and dark. Until first used, the page follows the system.
 * `className` sets its fill (a plain surface by default), for places that sit on a fill of their own.
 * `compact` is the small one for floating controls.
 */
export function ThemeToggle({ className = 'bg-surface hover:bg-subtle', compact = false }: { className?: string; compact?: boolean }) {
  const setTheme = useTheme((s) => s.setTheme)
  const dark = useIsDark()
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme'

  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={label}
      title={label}
      className={`flex shrink-0 items-center justify-center rounded-md text-ink transition-colors ${compact ? 'h-8 w-8' : 'h-11 w-11 sm:h-10 sm:w-10'} ${className}`}
    >
      {/* both icons are in the page and CSS picks one: the first paint is right even before React hydrates */}
      <Icon icon={Moon02Icon} size={compact ? 18 : 20} className="dark:hidden" />
      <Icon icon={Sun03Icon} size={compact ? 18 : 20} className="hidden dark:block" />
    </button>
  )
}
