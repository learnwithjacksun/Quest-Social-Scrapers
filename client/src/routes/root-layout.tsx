import { Suspense } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { ErrorBoundary } from '@/components/error-boundary'
import { Header } from '@/components/header'
import { ScrollToTop } from '@/components/scroll-to-top'
import { Skeleton } from '@/components/ui/states'

export function RootLayout() {
  const { pathname } = useLocation()
  return (
    <div className="flex min-h-dvh flex-col">
      <ScrollToTop />
      <Header />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <ErrorBoundary key={pathname.split('/')[1]}>
          <Suspense fallback={<Skeleton className="h-40" />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-sm text-muted sm:px-6">
          <span>Public data only. Use it responsibly.</span>
          <span className="flex gap-4">
            <Link to="/pricing" className="hover:text-ink">
              Pricing
            </Link>
            <Link to="/docs/limits" className="hover:text-ink">
              Limits
            </Link>
          </span>
        </div>
      </footer>
    </div>
  )
}
