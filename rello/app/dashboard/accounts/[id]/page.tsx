import { ArrowLeft01Icon } from '@hugeicons/core-free-icons'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { PageTitle } from '@/components/page-title'
import { Icon } from '@/components/ui/icon'
import { ZernioProblemView } from '@/components/zernio/gate'
import { AccountView } from '@/components/accounts/account-view'
import { loadAccountDetails } from '@/lib/accounts/details'
import { getSession } from '@/lib/auth/session'

export const metadata: Metadata = { title: 'Account' }

export default function AccountPage({ params }: PageProps<'/dashboard/accounts/[id]'>) {
  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/accounts" className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
          <Icon icon={ArrowLeft01Icon} size={16} />
          Accounts
        </Link>
        <PageTitle>Account</PageTitle>
      </div>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <AccountLoader params={params} />
      </Suspense>
    </div>
  )
}

async function AccountLoader({ params }: { params: PageProps<'/dashboard/accounts/[id]'>['params'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const { id } = await params
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) notFound()

  const loaded = await loadAccountDetails(session.email, id)
  if (loaded.state === 'blocked') return <ZernioProblemView problem={loaded.problem} what="show your accounts" />
  if (!loaded.data) notFound()
  return <AccountView details={loaded.data} />
}
