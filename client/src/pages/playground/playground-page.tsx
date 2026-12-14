import { ArrowLeft01Icon } from '@hugeicons/core-free-icons'
import { Link, useParams } from 'react-router-dom'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'
import { Empty, ErrorNote, Skeleton } from '@/components/ui/states'
import { errorMessage } from '@/lib/api'
import { useCatalog, usePlatform } from '@/lib/gateway'
import { useTitle } from '@/lib/use-title'
import { ActionList } from '@/pages/playground/action-list'
import { ActionPanel } from '@/pages/playground/action-panel'

/**
 * /play                      pick a platform
 * /play/:platform            pick one of its actions
 * /play/:platform/:action    fill in the params, run, inspect
 *
 * Wide screens show the three steps side by side; phones show one at a time.
 */
export default function PlaygroundPage() {
  const { platform, action } = useParams()
  const catalog = useCatalog()
  const current = usePlatform(platform)
  const selected = current.data?.categories.flatMap((c) => c.actions).find((a) => a.id === action)
  useTitle(selected ? `${selected.title} · Playground` : 'Playground')

  if (catalog.isError) return <ErrorNote message={errorMessage(catalog.error)} onRetry={() => void catalog.refetch()} />

  const step = action ? 3 : platform ? 2 : 1

  return (
    <>
      <h1 className="mb-4 text-2xl font-bold tracking-tight sm:text-3xl">Playground</h1>
      {platform && (
        <Link to={action ? `/play/${platform}` : '/play'} className={buttonClass('ghost', 'sm', 'mb-3 lg:hidden')}>
          <Icon icon={ArrowLeft01Icon} />
          {action ? 'All actions' : 'All platforms'}
        </Link>
      )}
      <div className="grid gap-5 lg:grid-cols-[220px_280px_minmax(0,1fr)]">
        <section aria-label="Platforms" className={step === 1 ? '' : 'hidden lg:block'}>
          <StepTitle n={1} title="Platform" />
          {catalog.isPending && <Skeleton className="h-60" />}
          <nav className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {catalog.data?.map((p) => (
              <Link
                key={p.id}
                to={`/play/${p.id}`}
                aria-current={current.data?.id === p.id ? 'page' : undefined}
                className={`flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 ${
                  current.data?.id === p.id ? 'bg-brand-soft' : 'bg-surface hover:bg-subtle'
                }`}
              >
                <PlatformBadge platform={p.id} />
                <span>
                  <span className="block font-semibold">{p.label}</span>
                  <span className="block text-xs text-muted">{p.action_count} actions</span>
                </span>
              </Link>
            ))}
          </nav>
        </section>

        <section aria-label="Actions" className={step === 2 ? '' : 'hidden lg:block'}>
          <StepTitle n={2} title="Action" />
          {!platform && <Empty title="Pick a platform">Its actions show up here.</Empty>}
          {platform && current.isPending && <Skeleton className="h-96" />}
          {platform && current.isError && <ErrorNote message={errorMessage(current.error)} />}
          {current.data && <ActionList key={current.data.id} platform={current.data} selected={action} />}
        </section>

        <section aria-label="Run" className={`min-w-0 ${step === 3 ? '' : 'hidden lg:block'}`}>
          <StepTitle n={3} title="Run" />
          {!action && <Empty title="Pick an action">Examples are filled in, so you can just press Run.</Empty>}
          {action && current.isPending && <Skeleton className="h-64" />}
          {action && current.data && !selected && <ErrorNote message={`${current.data.label} has no action “${action}”.`} />}
          {selected && current.data && <ActionPanel key={`${current.data.id}/${selected.id}`} platform={current.data} action={selected} />}
        </section>
      </div>
    </>
  )
}

function StepTitle({ n, title }: { n: number; title: string }) {
  return (
    <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs text-white">{n}</span>
      {title}
    </h2>
  )
}
