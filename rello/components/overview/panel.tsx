import { ArrowRight01Icon } from '@hugeicons/core-free-icons'
import type { IconSvgElement } from '@hugeicons/react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Card } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'

/** A titled card, with an optional "see all" link on the right. */
export function Panel({
  title,
  subtitle,
  action,
  className = '',
  children,
}: {
  title: string
  subtitle?: string
  action?: { href: string; label: string }
  className?: string
  children: ReactNode
}) {
  return (
    <Card className={`min-w-0 p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
        {action && (
          <Link href={action.href} className="inline-flex shrink-0 items-center gap-0.5 text-sm font-medium text-brand-text hover:underline">
            {action.label}
            <Icon icon={ArrowRight01Icon} size={16} />
          </Link>
        )}
      </div>
      {children}
    </Card>
  )
}

/** What a panel shows when it has nothing yet (or couldn't load): an icon, a line, and optionally a next step. */
export function EmptyState({ icon, title, body, children }: { icon: IconSvgElement; title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-md bg-subtle/60 px-4 py-8 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-muted">
        <Icon icon={icon} size={20} />
      </span>
      <p className="text-sm font-semibold">{title}</p>
      {body && <p className="max-w-xs text-sm text-muted">{body}</p>}
      {children}
    </div>
  )
}
