import { ArrowLeft01Icon } from '@hugeicons/core-free-icons'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { AutomationForm } from '@/components/automations/automation-form'
import { statusChip, StatsRow, whenText } from '@/components/automations/automation-item'
import { LogsView } from '@/components/automations/logs-view'
import { LinkTabs } from '@/components/explore/tabs'
import { PageTitle } from '@/components/page-title'
import { PlatformBadge } from '@/components/platform-badge'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/error-note'
import { Icon } from '@/components/ui/icon'
import { ZernioProblemView } from '@/components/zernio/gate'
import { first } from '@/components/zernio/notice'
import { getSession } from '@/lib/auth/session'
import { LOG_PAGE, loadAutomation, loadFormContext, loadLogs } from '@/lib/automations/data'
import { loadZernio, section } from '@/lib/zernio/api'

export const metadata: Metadata = { title: 'Automation' }

export default function AutomationPage({ params, searchParams }: PageProps<'/dashboard/automations/[id]'>) {
  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/automations" className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
          <Icon icon={ArrowLeft01Icon} size={16} />
          Automations
        </Link>
        <PageTitle>Automation</PageTitle>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <AutomationLoader params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function AutomationLoader({ params, searchParams }: { params: PageProps<'/dashboard/automations/[id]'>['params']; searchParams: PageProps<'/dashboard/automations/[id]'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const { id } = await params
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) notFound()
  const query = await searchParams
  const tab = first(query.tab) === 'settings' ? 'settings' : 'activity'
  const skip = Math.max(0, Math.min(10_000, Number.parseInt(first(query.skip) ?? '0', 10) || 0))

  const loaded = await loadZernio(session.email, 'automations', async (zernio) => {
    const automation = await loadAutomation(zernio, id)
    if (!automation) return null
    return {
      automation,
      // only the open tab's data is fetched
      logs: tab === 'activity' ? await section(() => loadLogs(zernio, id, skip)) : null,
      form: tab === 'settings' ? await loadFormContext(zernio) : null,
    }
  })
  if (loaded.state === 'blocked') return <ZernioProblemView problem={loaded.problem} what="answer comments for you" />
  if (!loaded.data) notFound()
  const { automation: a, logs, form } = loaded.data

  const base = `/dashboard/automations/${encodeURIComponent(id)}`
  return (
    <>
      <Card className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <PlatformBadge platform={a.platform} size="sm" />
          {statusChip(a.active)}
        </div>
        <h2 className="text-lg font-semibold break-words">{a.name}</h2>
        <p className="text-sm text-muted">When: {whenText(a)}</p>
        <StatsRow a={a} />
      </Card>
      <LinkTabs
        label="Automation"
        tabs={[
          { href: base, label: 'Activity', active: tab === 'activity' },
          { href: `${base}?tab=settings`, label: 'Settings', active: tab === 'settings' },
        ]}
      />
      {tab === 'activity' && logs && ('error' in logs ? (
        <ErrorNote message={logs.error.message} />
      ) : (
        <LogsView logs={logs.data} nextHref={logs.data.hasMore ? `${base}?skip=${skip + LOG_PAGE}` : null} />
      ))}
      {tab === 'settings' && form && (
        <div className="max-w-2xl">
          <AutomationForm accounts={form.accounts} posts={form.posts} postsFailed={form.postsFailed} automation={a} />
        </div>
      )}
    </>
  )
}
