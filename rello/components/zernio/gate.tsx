import { Alert02Icon, Link01Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { EmptyState } from '@/components/overview/panel'
import { ErrorNote } from '@/components/ui/error-note'
import { ZernioLinkButton } from '@/components/zernio-link-button'
import { startZernioLink } from '@/lib/zernio/actions'
import type { ZernioProblem } from '@/lib/zernio/api'

/**
 * What a Zernio-backed page shows instead of its content when it can't have any: not linked yet, Zernio wasn't
 * given permission for this area, the link ended, or Zernio itself said no (an add-on, a busy moment).
 * Nothing here is ever made up: no link, no numbers.
 */

function LinkCard({ title, body }: { title: string; body: string }) {
  return (
    <EmptyState icon={Link01Icon} title={title} body={body}>
      <form action={startZernioLink} className="mt-2">
        <ZernioLinkButton>Link Zernio</ZernioLinkButton>
      </form>
    </EmptyState>
  )
}

/** For a ZernioProblem a page caught while loading. `what` finishes "Rello uses your own Zernio account to …". */
export function ZernioProblemView({ problem, what }: { problem: ZernioProblem; what: string }) {
  switch (problem.kind) {
    case 'not-linked':
      return <LinkCard title="Link your Zernio account" body={`Rello uses your own Zernio account to ${what}. It takes a minute, and you can disconnect any time.`} />
    case 'scope':
      return <LinkCard title="One more permission needed" body={problem.message} />
    case 'expired':
      return <LinkCard title="Link Zernio again" body={problem.message} />
    case 'addon':
      return (
        <EmptyState icon={Alert02Icon} title="Needs a Zernio add-on" body={problem.message}>
          <a href="https://zernio.com" target="_blank" rel="noopener noreferrer" className="mt-2 text-sm font-semibold text-brand-text hover:underline">
            Open Zernio
          </a>
        </EmptyState>
      )
    default:
      return <ErrorNote message={problem.message} />
  }
}

/** Wherever a page can't help without accounts. */
export function NoAccounts({ children }: { children?: React.ReactNode }) {
  return (
    <EmptyState icon={Link01Icon} title="No accounts connected yet" body="Connect a social account and it will show up here.">
      <Link href="/dashboard/accounts" className="mt-2 text-sm font-semibold text-brand-text hover:underline">
        Connect an account
      </Link>
      {children}
    </EmptyState>
  )
}
