import { ArrowLeft01Icon } from '@hugeicons/core-free-icons'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { AutomationForm } from '@/components/automations/automation-form'
import { PageTitle } from '@/components/page-title'
import { NoAccounts, ZernioProblemView } from '@/components/zernio/gate'
import { Icon } from '@/components/ui/icon'
import { getSession } from '@/lib/auth/session'
import { loadFormContext } from '@/lib/automations/data'
import { loadZernio } from '@/lib/zernio/api'

export const metadata: Metadata = { title: 'New automation' }

export default function NewAutomationPage() {
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link href="/dashboard/automations" className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
          <Icon icon={ArrowLeft01Icon} size={16} />
          Automations
        </Link>
        <PageTitle>New automation</PageTitle>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <NewLoader />
      </Suspense>
    </div>
  )
}

async function NewLoader() {
  const session = await getSession()
  if (!session) redirect('/signup')
  const loaded = await loadZernio(session.email, 'automations', (zernio) => loadFormContext(zernio), true)
  if (loaded.state === 'blocked') return <ZernioProblemView problem={loaded.problem} what="answer comments for you" />
  const context = loaded.data
  if (context.accounts.length === 0) {
    return (
      <NoAccounts>
        <p className="max-w-xs text-xs text-muted">
          Automations work with Instagram, Facebook, TikTok, Threads, LinkedIn and YouTube accounts.
          {context.unsupported > 0 ? ' Zernio can’t run them on your other accounts yet.' : ''}
        </p>
      </NoAccounts>
    )
  }
  return <AutomationForm accounts={context.accounts} posts={context.posts} postsFailed={context.postsFailed} automation={null} />
}
