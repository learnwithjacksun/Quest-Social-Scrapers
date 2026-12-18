import { useLayoutEffect } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark' | 'system'

/**
 * The saved choice. Same key and shape as ../client, so the script in app/layout.tsx can read it
 * before the first paint.
 *
 * skipHydration: the first render in the browser must match the server's HTML, which knows nothing
 * about localStorage. useThemeSync() loads the saved value right after instead.
 */
export const useTheme = create<{ theme: Theme; setTheme: (t: Theme) => void }>()(
  persist((set) => ({ theme: 'system', setTheme: (theme) => set({ theme }) }), { name: 'theme', skipHydration: true }),
)

const systemDark = () => matchMedia('(prefers-color-scheme: dark)')

const isDark = (theme: Theme) => theme === 'dark' || (theme === 'system' && systemDark().matches)

/**
 * Keeps the .dark class on <html> in step with the saved choice and, until a choice is made, the
 * system setting. Call it once, from a Client Component that is always on the page.
 *
 * A layout effect (runs before paint) on purpose: in development React's Strict Mode remount resets
 * <html> to only the classes its JSX names, clearing the one the layout's script added. Applying it
 * again here puts it back before anything is drawn. In production this changes nothing.
 */
export function useThemeSync() {
  useLayoutEffect(() => {
    void useTheme.persist.rehydrate()
    const apply = () => document.documentElement.classList.toggle('dark', isDark(useTheme.getState().theme))
    apply()

    const unsubscribe = useTheme.subscribe(apply)
    const media = systemDark()
    media.addEventListener('change', apply)
    return () => {
      unsubscribe()
      media.removeEventListener('change', apply)
    }
  }, [])
}
