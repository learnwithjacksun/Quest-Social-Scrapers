import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { ErrorNote, Skeleton } from '@/components/ui/states'
import { errorMessage } from '@/lib/api'
import { useSession } from '@/lib/gateway'

/** Pages for signed-in people: others go to sign in, and come back afterwards. */
export function RequireAuth() {
  const session = useSession()
  const location = useLocation()
  if (session.isPending) return <Skeleton className="h-40" />
  if (session.isError) return <ErrorNote message={errorMessage(session.error)} onRetry={() => void session.refetch()} />
  if (!session.data.user) {
    const next = location.pathname + location.search
    return <Navigate to={`/signin?next=${encodeURIComponent(next)}`} replace />
  }
  return <Outlet />
}
