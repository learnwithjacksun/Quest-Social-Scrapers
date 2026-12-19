import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { ComposeForm } from '@/components/compose/compose-form'
import { PageTitle } from '@/components/page-title'
import { ZernioProblemView, NoAccounts } from '@/components/zernio/gate'
import { getSession } from '@/lib/auth/session'
import { loadComposeData } from '@/lib/publish/compose-data'
import { getPublishTargets } from '@/lib/publish/targets'
import { problemOf } from '@/lib/zernio/api'

export const metadata: Metadata = { title: 'Compose' }

export default function ComposePage({ searchParams }: PageProps<'/dashboard/compose'>) {
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <PageTitle>Compose</PageTitle>
        <p className="mt-1 text-sm text-muted">Write a post once and send it to any of your connected accounts, now or later.</p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <ComposeLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

async function ComposeLoader({ searchParams }: { searchParams: PageProps<'/dashboard/compose'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const query = await searchParams

  const targets = await getPublishTargets(session.email)
  if (!targets.canPost) {
    return targets.reason ? <ZernioProblemView problem={problemOf(targets.reason)} what="write and schedule your posts" /> : <NoAccounts />
  }

  const data = await loadComposeData(
    session.email,
    { source: first(query.source), edit: first(query.edit), account: first(query.account), date: first(query.date) },
    targets.accounts,
  )
  // the form remembers what was typed: a different post (or a new one) starts it afresh
  return <ComposeForm key={`${data.editing?.id ?? ''}|${first(query.source) ?? ''}|${first(query.account) ?? ''}`} data={data} initialDate={first(query.date)} />
}
