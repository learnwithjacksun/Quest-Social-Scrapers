import { Tick02Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { Panel } from '@/components/overview/panel'
import { Icon } from '@/components/ui/icon'

type Step = { title: string; done: boolean; href: string; cta: string }
type Progress = { linked: boolean; accounts: number; scheduled: number }

const stepsFor = ({ linked, accounts, scheduled }: Progress): Step[] => [
  { title: 'Create your Rello account', done: true, href: '/dashboard', cta: '' },
  { title: 'Link your Zernio account', done: linked, href: '/connect', cta: 'Link' },
  { title: 'Connect a social account', done: accounts > 0, href: '/dashboard/accounts', cta: 'Connect' },
  { title: 'Schedule your first post', done: scheduled > 0, href: '/dashboard/compose', cta: 'Write' },
]

/** True once every step is done: the checklist has nothing left to say, so the page gives its space to something else. */
export const setupComplete = (progress: Progress) => stepsFor(progress).every((s) => s.done)

/** A short checklist to get set up. */
export function GetStarted({ className, ...progress }: Progress & { className?: string }) {
  const steps = stepsFor(progress)
  const done = steps.filter((s) => s.done).length

  return (
    <Panel title="Get started" subtitle={`${done} of ${steps.length} done`} className={className}>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-subtle" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="Setup progress">
        <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ul className="space-y-1">
        {steps.map((s) => (
          <li key={s.title} className="flex items-center gap-3 py-1.5">
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                s.done ? 'bg-brand text-white' : 'ring-1 ring-strong ring-inset'
              }`}
            >
              {s.done && <Icon icon={Tick02Icon} size={13} />}
            </span>
            <span className={`min-w-0 flex-1 text-sm ${s.done ? 'text-muted line-through' : 'font-medium'}`}>{s.title}</span>
            {!s.done && (
              <Link href={s.href} className="shrink-0 text-sm font-medium text-brand-text hover:underline">
                {s.cta}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  )
}
