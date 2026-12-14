import { Toaster } from 'sonner'
import { useTheme } from '@/lib/theme'

export function Toasts() {
  const theme = useTheme((s) => s.theme)
  return <Toaster richColors position="bottom-center" theme={theme} />
}
