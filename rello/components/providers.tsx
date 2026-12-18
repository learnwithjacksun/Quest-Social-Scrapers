'use client'

import { QueryClientProvider } from '@tanstack/react-query'
import NextTopLoader from 'nextjs-toploader'
import { Toaster } from 'sonner'
import { getQueryClient } from '@/lib/query-client'
import { useTheme, useThemeSync } from '@/lib/theme'

export function Providers({ children }: { children: React.ReactNode }) {
  // getQueryClient() is not in state on purpose: it already returns a stable client in the browser.
  const queryClient = getQueryClient()
  const theme = useTheme((s) => s.theme)
  useThemeSync()

  return (
    <QueryClientProvider client={queryClient}>
      <NextTopLoader color="var(--brand)" height={2} showSpinner={false} shadow={false} />
      {children}
      <Toaster richColors position="bottom-center" theme={theme} />
    </QueryClientProvider>
  )
}
