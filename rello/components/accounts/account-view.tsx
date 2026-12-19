import { ArrowUpRight01Icon, EyeIcon, PencilEdit02Icon, PulseRectangle01Icon, UserAdd01Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { RemoteImg } from '@/components/explore/remote-img'
import { formatCompact, formatPercent, pctChange } from '@/components/overview/format'
import { PerformanceChart } from '@/components/overview/performance-chart'
import { StatCard } from '@/components/overview/stat-card'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
import { ZernioProblemView } from '@/components/zernio/gate'
import { WINDOW_DAYS, type AccountDetails, type AccountMetrics } from '@/lib/accounts/details'
import { safeHref } from '@/lib/safe'
import { platformLabel } from '@/lib/zernio/platforms'

/** One account in full: who it is, whether it works, and (with Zernio's analytics add-on) how it is doing. */
export function AccountView({ details }: { details: AccountDetails }) {
  const { account, health, metrics } = details
  const link = safeHref(account.url)

  return (
    <>
      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="relative shrink-0">
          <span className="block h-16 w-16 overflow-hidden rounded-full bg-subtle">
            <RemoteImg src={account.avatar} className="h-full w-full object-cover" />
          </span>
          <span className="absolute -right-1 -bottom-1 rounded-md ring-2 ring-surface">
            <PlatformBadge platform={account.platform} size="md" />
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-bold">{account.name}</h2>
          <p className="truncate text-sm text-muted">
            {account.handle ? `@${account.handle} · ` : ''}
            {platformLabel(account.platform)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!account.needsReconnect && !account.disabled && (
            <Link href={`/dashboard/compose?account=${encodeURIComponent(account.id)}`} className={buttonClass('primary', 'md')}>
              <Icon icon={PencilEdit02Icon} />
              Post to this account
            </Link>
          )}
          {link && (
            <a href={link} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'md')}>
              Open on {platformLabel(account.platform)}
              <Icon icon={ArrowUpRight01Icon} size={16} />
            </a>
          )}
        </div>
      </Card>

      {account.needsReconnect && (
        <p role="alert" className="rounded-md bg-amber-500/15 p-3 text-sm text-amber-800 dark:text-amber-200">
          This account needs to be connected again before Rello can post to it. Go back to Accounts and choose Reconnect.
        </p>
      )}
      {health && health.status && health.status !== 'healthy' && health.message && (
        <p role="status" className="rounded-md bg-amber-500/15 p-3 text-sm text-amber-800 dark:text-amber-200">
          {health.message}
        </p>
      )}

      {metrics.ok ? <Numbers data={metrics.data} fallbackFollowers={account.followers} /> : <ZernioProblemView problem={metrics.problem} what="show your account numbers" />}
    </>
  )
}

function Numbers({ data, fallbackFollowers }: { data: AccountMetrics; fallbackFollowers?: number }) {
  const { followers, totals, engagementRate, daily } = data
  const latest = followers.at(-1)?.followers ?? fallbackFollowers
  const first = followers[0]?.followers
  const change = latest !== undefined ? pctChange(latest, first) : undefined
  return (
    <>
      <section aria-label="Account numbers" className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard
          label="Followers"
          icon={UserAdd01Icon}
          value={latest !== undefined ? formatCompact(latest) : '—'}
          change={change}
          hint={latest === undefined ? 'Needs Zernio’s analytics add-on' : `last ${WINDOW_DAYS} days`}
          series={followers.map((f) => f.followers)}
        />
        <StatCard label="Impressions" icon={EyeIcon} value={formatCompact(totals.impressions)} hint={`last ${WINDOW_DAYS} days · ${totals.posts} post${totals.posts === 1 ? '' : 's'}`} />
        <StatCard
          label="Engagement rate"
          icon={PulseRectangle01Icon}
          value={engagementRate === null ? '—' : formatPercent(engagementRate)}
          hint={engagementRate === null ? 'No posts in this window' : 'likes, comments, shares and saves'}
        />
      </section>
      <PerformanceChart daily={daily} days={WINDOW_DAYS} />
    </>
  )
}
