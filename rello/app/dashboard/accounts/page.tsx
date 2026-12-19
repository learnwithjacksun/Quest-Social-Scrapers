import { Link01Icon } from '@hugeicons/core-free-icons'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { AccountCard } from '@/components/accounts/account-card'
import { ConnectGrid } from '@/components/accounts/connect-grid'
import { CreatorGridSkeleton } from '@/components/explore/states'
import { EmptyState, Panel } from '@/components/overview/panel'
import { PageTitle } from '@/components/page-title'
import { ZernioProblemView } from '@/components/zernio/gate'
import { first, Notice, PROBLEM_MESSAGES } from '@/components/zernio/notice'
import { getSession } from '@/lib/auth/session'
import { loadZernio } from '@/lib/zernio/api'
import { listConnectedAccounts } from '@/lib/zernio/accounts'
import { connectableIds, platformLabel } from '@/lib/zernio/platforms'

export const metadata: Metadata = { title: 'Accounts' }

export default function AccountsPage({ searchParams }: PageProps<'/dashboard/accounts'>) {
  return (
    <div className="space-y-6">
      <div>
        <PageTitle>Accounts</PageTitle>
        <p className="mt-1 text-sm text-muted">The social accounts Rello can post to, through your Zernio account.</p>
      </div>
      <Suspense fallback={<CreatorGridSkeleton count={3} />}>
        <AccountsLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function AccountsLoader({ searchParams }: { searchParams: PageProps<'/dashboard/accounts'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const query = await searchParams
  const one = first

  const connected = one(query.connected)
  const problem = one(query.problem)
  const notice = problem && PROBLEM_MESSAGES[problem]
    ? <Notice tone="bad">{PROBLEM_MESSAGES[problem]}</Notice>
    : connected
      ? <Notice tone="good">{connectableIds.includes(connected) ? `${platformLabel(connected)} connected.` : 'Account connected.'}</Notice>
      : one(query.removed)
        ? <Notice tone="good">Account disconnected.</Notice>
        : null

  const loaded = await loadZernio(session.email, 'accounts', listConnectedAccounts)
  if (loaded.state === 'blocked') {
    return (
      <>
        {notice}
        <ZernioProblemView problem={loaded.problem} what="connect and post to your social accounts" />
      </>
    )
  }
  const { accounts, hasAnalytics } = loaded.data

  return (
    <>
      {notice}
      <Panel title="Connected" subtitle={accounts.length ? `${accounts.length} account${accounts.length === 1 ? '' : 's'}` : undefined}>
        {accounts.length === 0 ? (
          <EmptyState icon={Link01Icon} title="No accounts connected yet" body="Connect one below, and Rello can post to it, show its numbers and answer its comments." />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {accounts.map((a) => (
              <AccountCard key={a.id} account={a} />
            ))}
          </div>
        )}
        {accounts.length > 0 && !hasAnalytics && (
          <p className="mt-3 text-xs text-muted">Follower counts and account numbers need Zernio’s analytics add-on.</p>
        )}
      </Panel>
      <Panel title="Connect an account" subtitle="You sign in on the platform’s own page. Rello never sees your password.">
        <ConnectGrid />
      </Panel>
    </>
  )
}
