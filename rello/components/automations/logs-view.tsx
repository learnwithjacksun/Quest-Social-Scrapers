import { Time02Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { LocalTime } from '@/components/overview/local-time'
import { EmptyState } from '@/components/overview/panel'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import type { AutomationLog, AutomationLogs } from '@/lib/automations/data'

const LOOK: Record<AutomationLog['status'], { text: string; style: string }> = {
  sent: { text: 'Sent', style: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  failed: { text: 'Failed', style: 'bg-red-500/10 text-red-700 dark:text-red-300' },
  skipped: { text: 'Skipped', style: 'bg-subtle text-muted' },
  gated: { text: 'Waiting for a follow', style: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  pending: { text: 'Pending', style: 'bg-brand-soft text-brand-text' },
}

/** What the automation did lately: who commented, and whether the answer went out. */
export function LogsView({ logs, nextHref }: { logs: AutomationLogs; nextHref: string | null }) {
  if (logs.logs.length === 0) {
    return <EmptyState icon={Time02Icon} title="Nothing yet" body="When a comment matches, it shows up here with what happened." />
  }
  return (
    <div className="space-y-3">
      {logs.contentNotRetained && <p className="rounded-md bg-subtle px-3 py-2 text-xs text-muted">The platform keeps no comment text, so only names and results are shown.</p>}
      <Card className="divide-y divide-subtle">
        {logs.logs.map((log) => (
          <div key={log.id} className="flex min-w-0 items-start gap-3 p-3 sm:p-4">
            <span className={`mt-0.5 inline-flex shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${LOOK[log.status].style}`}>{LOOK[log.status].text}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium break-words">{log.who}</p>
              {log.comment && <p className="line-clamp-2 text-sm break-words text-muted">{log.comment}</p>}
              {log.error && <p className="line-clamp-2 text-xs break-words text-red-700 dark:text-red-300">{log.error}</p>}
            </div>
            {log.at && <span className="shrink-0 text-xs text-muted"><LocalTime iso={log.at} /></span>}
          </div>
        ))}
      </Card>
      {nextHref && <Link href={nextHref} className={buttonClass('secondary', 'sm')}>Older</Link>}
    </div>
  )
}
