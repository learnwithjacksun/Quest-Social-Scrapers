import { Moon02Icon, Sun03Icon } from '@hugeicons/core-free-icons'
import { useSyncExternalStore } from 'react'
import { Icon } from '@/components/ui/icon'
import { useTheme } from '@/lib/theme'

/** Whether the page is dark right now (a saved choice, or the system's). */
function useIsDark() {
  return useSyncExternalStore(
    (changed) => {
      const observer = new MutationObserver(changed)
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
      return () => observer.disconnect()
    },
    () => document.documentElement.classList.contains('dark'),
  )
}

/** Switches between light and dark. Until first used, the app follows the system. */
export function ThemeToggle() {
  const setTheme = useTheme((s) => s.setTheme)
  const dark = useIsDark()
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme'
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={label}
      title={label}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-ink hover:bg-subtle sm:h-10 sm:w-10"
    >
      <Icon icon={dark ? Sun03Icon : Moon02Icon} size={20} />
    </button>
  )
}
