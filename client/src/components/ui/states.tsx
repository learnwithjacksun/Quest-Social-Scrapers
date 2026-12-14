import { Alert02Icon } from '@hugeicons/core-free-icons'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

export function Skeleton({ className = 'h-10' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-subtle ${className}`} />
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface p-6 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  )
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
      <Icon icon={Alert02Icon} />
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}
