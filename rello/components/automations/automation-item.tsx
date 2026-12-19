import Link from 'next/link'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { ConfirmButton } from '@/components/ui/confirm-button'
import { deleteAutomation, setAutomationActive } from '@/lib/automations/actions'
import type { Automation } from '@/lib/automations/data'
import { sendsDm, triggerLabel } from '@/lib/automations/rules'

export const statusChip = (active: boolean) =>
  active
    ? <span className="inline-flex shrink-0 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">Active</span>
    : <span className="inline-flex shrink-0 rounded-md bg-subtle px-2 py-0.5 text-xs font-medium text-muted">Paused</span>

/** "When someone comments “price” or “link” on any post" */
export function whenText(a: Automation): string {
  if (a.trigger !== 'comment') return triggerLabel(a.trigger)
  const words = a.keywords.length > 0 ? a.keywords.slice(0, 3).map((w) => `“${w}”`).join(', ') + (a.keywords.length > 3 ? ` and ${a.keywords.length - 3} more` : '') : 'anything'
  return `Someone comments ${words} on ${a.platformPostId || a.pendingPost ? 'one post' : 'any post'}`
}

export function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0">
      <p className="text-lg font-semibold tabular-nums">{value.toLocaleString('en')}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  )
}

export function StatsRow({ a }: { a: Automation }) {
  const dm = sendsDm(a.platform)
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2">
      <Stat label="Matched comments" value={a.stats.triggered} />
      {dm && <Stat label="Messages sent" value={a.stats.dmsSent} />}
      {a.stats.dmsFailed > 0 && <Stat label="Failed" value={a.stats.dmsFailed} />}
      {a.stats.linkClicks > 0 && <Stat label="Link clicks" value={a.stats.linkClicks} />}
    </div>
  )
}

/** One automation in the list: what starts it, what it says, how it has done, and what can be done to it. */
export function AutomationItem({ automation: a, accountName }: { automation: Automation; accountName: string | null }) {
  const dm = sendsDm(a.platform)
  const says = dm ? a.dmMessage : a.commentReply
  const href = `/dashboard/automations/${encodeURIComponent(a.id)}`
  return (
    <Card className="min-w-0 space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <PlatformBadge platform={a.platform} size="sm" />
        {statusChip(a.active)}
        {accountName && <span className="min-w-0 truncate text-xs text-muted">{accountName}</span>}
      </div>
      <div className="min-w-0 space-y-1">
        <Link href={href} className="block text-base font-semibold break-words hover:underline">{a.name}</Link>
        <p className="text-sm text-muted">When: {whenText(a)}</p>
        {says && <p className="line-clamp-2 text-sm break-words text-muted">{dm ? 'Sends' : 'Replies'}: “{says}”</p>}
      </div>
      <StatsRow a={a} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href} className={buttonClass('secondary', 'sm')}>Details</Link>
        <Link href={`${href}?tab=settings`} className={buttonClass('secondary', 'sm')}>Edit</Link>
        <form action={setAutomationActive}>
          <input type="hidden" name="automation" value={a.id} />
          <input type="hidden" name="active" value={a.active ? '0' : '1'} />
          <button type="submit" className={buttonClass('ghost', 'sm')}>{a.active ? 'Pause' : 'Resume'}</button>
        </form>
        <ConfirmButton action={deleteAutomation} fields={{ automation: a.id }} label="Delete" question="Delete this automation?" />
      </div>
    </Card>
  )
}
