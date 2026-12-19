import Link from 'next/link'
import { DisconnectButton } from '@/components/accounts/disconnect-button'
import { RemoteImg } from '@/components/explore/remote-img'
import { formatCompact } from '@/components/overview/format'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { reconnectAccount } from '@/lib/accounts/actions'
import { platformLabel } from '@/lib/zernio/platforms'
import type { ConnectedAccount } from '@/lib/zernio/accounts'

/** One connected account: who it is, whether it works, and what to do about it. */
export function AccountCard({ account }: { account: ConnectedAccount }) {
  const status = account.needsReconnect
    ? { text: 'Needs reconnecting', style: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' }
    : account.disabled
      ? { text: 'Paused in Zernio', style: 'bg-subtle text-muted' }
      : { text: 'Connected', style: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' }

  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative shrink-0">
          <span className="block h-12 w-12 overflow-hidden rounded-full bg-subtle">
            <RemoteImg src={account.avatar} className="h-full w-full object-cover" />
          </span>
          <span className="absolute -right-1 -bottom-1 rounded-md ring-2 ring-surface">
            <PlatformBadge platform={account.platform} size="sm" />
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{account.name}</p>
          <p className="truncate text-sm text-muted">
            {account.handle ? `@${account.handle}` : platformLabel(account.platform)}
            {account.followers !== undefined ? ` · ${formatCompact(account.followers)} followers` : ''}
          </p>
        </div>
        <span className={`hidden shrink-0 rounded-md px-2 py-0.5 text-xs font-medium sm:inline ${status.style}`}>{status.text}</span>
      </div>
      <span className={`inline-flex w-fit rounded-md px-2 py-0.5 text-xs font-medium sm:hidden ${status.style}`}>{status.text}</span>

      <div className="mt-auto flex flex-wrap items-center gap-2">
        <Link href={`/dashboard/accounts/${encodeURIComponent(account.id)}`} className={buttonClass('secondary', 'sm')}>
          Details
        </Link>
        {account.needsReconnect && (
          <form action={reconnectAccount}>
            <input type="hidden" name="platform" value={account.platform} />
            <input type="hidden" name="account" value={account.id} />
            <button type="submit" className={buttonClass('primary', 'sm')}>
              Reconnect
            </button>
          </form>
        )}
        <DisconnectButton accountId={account.id} name={account.name} />
      </div>
    </Card>
  )
}
