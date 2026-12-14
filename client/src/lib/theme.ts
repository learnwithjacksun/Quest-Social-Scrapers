import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark' | 'system'

export const useTheme = create<{ theme: Theme; setTheme: (t: Theme) => void }>()(
  persist((set) => ({ theme: 'system', setTheme: (theme) => set({ theme }) }), { name: 'theme' }),
)

const dark = window.matchMedia('(prefers-color-scheme: dark)')

function apply(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && dark.matches))
}

useTheme.subscribe((s) => apply(s.theme))
dark.addEventListener('change', () => apply(useTheme.getState().theme))
apply(useTheme.getState().theme)
