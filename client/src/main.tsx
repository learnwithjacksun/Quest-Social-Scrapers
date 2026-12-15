import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from '@/App'
import { Toasts } from '@/components/toasts'
import { envError } from '@/lib/env'
import { queryClient } from '@/lib/query-client'
import '@/lib/theme'
import './index.css'

// devtools are a development dependency: not in the production bundle
const Devtools = import.meta.env.DEV
  ? lazy(() => import('@tanstack/react-query-devtools').then((m) => ({ default: m.ReactQueryDevtools })))
  : null

const root = createRoot(document.getElementById('root')!)

if (envError) {
  // a missing build variable must not look like a blank page
  root.render(
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-3 p-6">
      <h1 className="text-xl font-semibold">This app is not configured</h1>
      <p className="text-muted">{envError}</p>
    </main>,
  )
} else {
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
        <Toasts />
        {Devtools && (
          <Suspense>
            <Devtools initialIsOpen={false} />
          </Suspense>
        )}
      </QueryClientProvider>
    </StrictMode>,
  )
}
