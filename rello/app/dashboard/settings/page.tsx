import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { PageTitle } from '@/components/page-title'
import { SettingsView } from '@/components/settings/settings-view'
import { first, Notice, PROBLEM_MESSAGES } from '@/components/zernio/notice'
import { getSession } from '@/lib/auth/session'
import { getLinkStatus } from '@/lib/zernio/link'

export const metadata: Metadata = { title: 'Settings' }

export default function SettingsPage({ searchParams }: PageProps<'/dashboard/settings'>) {
  return (
    <div className="space-y-6">
      <PageTitle>Settings</PageTitle>
      <Suspense fallback={<div className="h-96 max-w-2xl animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <SettingsLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function SettingsLoader({ searchParams }: { searchParams: PageProps<'/dashboard/settings'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const query = await searchParams
  const link = await getLinkStatus(session.email)
  const problem = first(query.problem)

  return (
    <>
      {problem && PROBLEM_MESSAGES[problem] && <div className="max-w-2xl"><Notice tone="bad">{PROBLEM_MESSAGES[problem]}</Notice></div>}
      {first(query.done) === 'unlinked' && <div className="max-w-2xl"><Notice tone="good">Zernio is disconnected.</Notice></div>}
      <SettingsView
        email={session.email}
        link={link ? { account: link.zernioEmail ?? link.zernioName, linkedAt: link.linkedAt.toISOString(), scopes: link.scopes } : null}
      />
    </>
  )
}
