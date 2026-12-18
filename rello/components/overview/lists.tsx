import { Alert02Icon, Calendar03Icon, Clock01Icon, UserGroupIcon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { formatCompact, platformName } from '@/components/overview/format'
import { LocalTime } from '@/components/overview/local-time'
import { EmptyState, Panel } from '@/components/overview/panel'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'
import type { Account, Posts } from '@/lib/overview/types'

const UNAVAILABLE = 'We couldn’t load this just now. It will come back on its own.'

export function UpcomingPosts({ posts, className }: { posts: Posts | null; className?: string }) {
  return (
    <Panel title="Upcoming posts" subtitle={posts ? `${posts.scheduled} scheduled` : undefined} action={{ href: '/dashboard/calendar', label: 'Calendar' }} className={className}>
      {!posts ? (
        <EmptyState icon={Alert02Icon} title="Posts unavailable" body={UNAVAILABLE} />
      ) : posts.upcoming.length === 0 ? (
        <EmptyState icon={Calendar03Icon} title="Nothing scheduled yet" body="Queue a few posts and they will go out on their own.">
          <Link href="/dashboard/compose" className={buttonClass('primary', 'sm', 'mt-2')}>
            Schedule a post
          </Link>
        </EmptyState>
      ) : (
        <ul className="divide-y divide-strong">
          {posts.upcoming.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <div className="flex shrink-0 -space-x-1.5">
                {p.platforms.slice(0, 3).map((pl) => (
                  <span key={pl} className="rounded-md ring-2 ring-surface">
                    <PlatformBadge platform={pl} size="md" />
                  </span>
                ))}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.text || 'Untitled post'}</p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                  <Icon icon={Clock01Icon} size={13} />
                  <LocalTime iso={p.scheduledFor} />
                </p>
              </div>
              <span className="hidden shrink-0 rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-text sm:inline">
                Scheduled
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

export function ConnectedAccounts({ accounts, className }: { accounts: Account[] | null; className?: string }) {
  return (
    <Panel title="Connected accounts" subtitle={accounts ? `${accounts.length} connected` : undefined} action={{ href: '/dashboard/accounts', label: 'Manage' }} className={className}>
      {!accounts ? (
        <EmptyState icon={Alert02Icon} title="Accounts unavailable" body={UNAVAILABLE} />
      ) : accounts.length === 0 ? (
        <EmptyState icon={UserGroupIcon} title="No accounts connected" body="Connect a profile to start publishing from Rello.">
          <Link href="/dashboard/accounts" className={buttonClass('primary', 'sm', 'mt-2')}>
            Connect an account
          </Link>
        </EmptyState>
      ) : (
        <ul className="divide-y divide-strong">
          {accounts.slice(0, 6).map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <PlatformBadge platform={a.platform} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{a.handle ? `@${a.handle}` : a.name}</p>
                <p className="text-xs text-muted">{platformName(a.platform)}</p>
              </div>
              {a.followers !== undefined && (
                <p className="shrink-0 text-right text-sm font-semibold tabular-nums">
                  {formatCompact(a.followers)}
                  <span className="block text-xs font-normal text-muted">followers</span>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
