import { ArrowDownRight01Icon, ArrowUpRight01Icon } from '@hugeicons/core-free-icons'
import type { IconSvgElement } from '@hugeicons/react'
import type { ReactNode } from 'react'
import { Sparkline } from '@/components/overview/sparkline'
import { Card } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'

/** "▲ 12.4%" in green, or red when it fell. Nothing when there is no change to show. */
export function Change({ value }: { value?: number }) {
  if (value === undefined || !Number.isFinite(value)) return null
  const up = value >= 0
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
        up ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'
      }`}
    >
      <Icon icon={up ? ArrowUpRight01Icon : ArrowDownRight01Icon} size={14} />
      {Math.abs(value).toFixed(1)}%
    </span>
  )
}

/** One headline number: label, big value, how it moved, and a trend line when there is one. */
export function StatCard({
  label,
  icon,
  value,
  change,
  hint,
  series,
  footer,
}: {
  label: string
  icon: IconSvgElement
  value: string
  change?: number
  hint?: ReactNode
  series?: number[]
  /** anything extra under the number (a bar, a note) */
  footer?: ReactNode
}) {
  return (
    <Card className="flex min-w-0 flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted">{label}</p>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-text max-sm:hidden">
          <Icon icon={icon} size={18} />
        </span>
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">{value}</p>
      <div className="mt-1 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <Change value={change} />
        {hint}
      </div>
      {series && series.length > 1 && <Sparkline values={series} className="mt-3 text-brand" />}
      {footer}
    </Card>
  )
}
