import { FlashIcon } from '@hugeicons/core-free-icons'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { AutomationItem } from '@/components/automations/automation-item'
import { EmptyState } from '@/components/overview/panel'
import { PageTitle } from '@/components/page-title'
import { buttonClass } from '@/components/ui/button-styles'
import { ZernioProblemView } from '@/components/zernio/gate'
import { QueryNotice } from '@/components/zernio/notice'
import { getSession } from '@/lib/auth/session'
import { listAutomations } from '@/lib/automations/data'
import { loadZernio, section } from '@/lib/zernio/api'
import { listConnectedAccounts } from '@/lib/zernio/accounts'

export const metadata: Metadata = { title: 'Automations' }

export default function AutomationsPage({ searchParams }: PageProps<'/dashboard/automations'>) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <PageTitle>Automations</PageTitle>
          <p className="mt-1 text-sm text-muted">
            Answer comments for you. When someone comments a keyword on your post, Zernio sends them a private message (Instagram and Facebook) or replies in public (TikTok, Threads, LinkedIn and YouTube).
          </p>
        </div>
        <Link href="/dashboard/automations/new" className={buttonClass('primary', 'md')}>New automation</Link>
      </div>
      <Suspense fallback={<div className="h-48 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <AutomationsLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

const DONE = { saved: 'Automation saved.', paused: 'Automation paused.', resumed: 'Automation is on again.', deleted: 'Automation deleted.' }

async function AutomationsLoader({ searchParams }: { searchParams: PageProps<'/dashboard/automations'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const query = await searchParams

  const loaded = await loadZernio(session.email, 'automations', async (zernio) => {
    const [automations, accounts] = await Promise.all([listAutomations(zernio), section(() => listConnectedAccounts(zernio))])
    return { automations, accounts: 'data' in accounts ? accounts.data.accounts : [] }
  })
  if (loaded.state === 'blocked') return <ZernioProblemView problem={loaded.problem} what="answer comments for you" />
  const { automations, accounts } = loaded.data
  const nameOf = (id: string) => accounts.find((a) => a.id === id)?.name ?? null

  return (
    <>
      <QueryNotice query={query} done={DONE} />
      {automations.length === 0 ? (
        <EmptyState icon={FlashIcon} title="No automations yet" body="Make one and it starts answering comments from the moment it is on.">
          <Link href="/dashboard/automations/new" className={buttonClass('primary', 'sm', 'mt-2')}>Make your first automation</Link>
        </EmptyState>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {automations.map((a) => <AutomationItem key={a.id} automation={a} accountName={nameOf(a.accountId)} />)}
        </div>
      )}
      <p className="text-sm text-muted">
        Looking for message sequences, flows or ad rules? Those live in{' '}
        <a href="https://zernio.com" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-text hover:underline">Zernio</a>.
      </p>
    </>
  )
}
