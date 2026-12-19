import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons'
import type { ReactNode } from 'react'
import { LocalTime } from '@/components/overview/local-time'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmButton } from '@/components/ui/confirm-button'
import { Icon } from '@/components/ui/icon'
import { ZernioLinkButton } from '@/components/zernio-link-button'
import { signOut } from '@/lib/auth/actions'
import { unlinkFromSettings, deleteMyAccount } from '@/lib/settings/actions'
import { allowed, type Area } from '@/lib/zernio/api'
import { startZernioLink } from '@/lib/zernio/actions'
import { ClearLibrary } from './clear-library'
import { ThemeChoice } from './theme-choice'

/** What Settings needs to know about the Zernio link (the page reads it from the database, no call to Zernio). */
export type LinkInfo = { account?: string; linkedAt: string; scopes: string[] }

const AREAS: { area: Area; label: string; write: boolean }[] = [
  { area: 'posts', label: 'Posts and scheduling', write: true },
  { area: 'accounts', label: 'Connected accounts', write: true },
  { area: 'messaging', label: 'Comments and messages', write: true },
  { area: 'automations', label: 'Automations', write: true },
  { area: 'analytics', label: 'Analytics', write: false },
]

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </Card>
  )
}

function ZernioSection({ link }: { link: LinkInfo | null }) {
  if (!link) {
    return (
      <Section title="Zernio" hint="Optional, but needed for publishing, scheduling, comments, messages and automations. Rello does those through your own Zernio account.">
        <form action={startZernioLink}>
          <ZernioLinkButton>Link Zernio</ZernioLinkButton>
        </form>
      </Section>
    )
  }
  const rows = AREAS.map((a) => ({ ...a, on: allowed(link.scopes, a.area, a.write), readOnly: a.write && !allowed(link.scopes, a.area, true) && allowed(link.scopes, a.area) }))
  const complete = rows.every((r) => r.on)
  return (
    <Section title="Zernio" hint="What Rello may do in your Zernio account.">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Icon icon={CheckmarkCircle02Icon} size={18} className="text-brand-text" />
        <span>
          Linked{link.account ? <> as <b className="break-all">{link.account}</b></> : ''}, <LocalTime iso={link.linkedAt} />
        </span>
      </p>
      <ul className="divide-y divide-subtle" aria-label="Permissions">
        {rows.map((r) => (
          <li key={r.area} className="flex items-center justify-between gap-3 py-2 text-sm first:pt-0 last:pb-0">
            <span>{r.label}</span>
            <span className={r.on ? 'font-medium text-emerald-700 dark:text-emerald-300' : 'text-muted'}>{r.on ? 'Allowed' : r.readOnly ? 'View only' : 'Not allowed'}</span>
          </li>
        ))}
      </ul>
      {!complete && <p className="text-sm text-muted">Some permissions are off, so those parts of Rello won’t work. Link again and approve everything to turn them on.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {!complete && (
          <form action={startZernioLink}>
            <ZernioLinkButton>Link again</ZernioLinkButton>
          </form>
        )}
        <ConfirmButton action={unlinkFromSettings} fields={{}} label="Disconnect Zernio" question="Disconnect Zernio?" confirmLabel="Disconnect" />
      </div>
      <p className="text-xs text-muted">Disconnecting only stops Rello. Your accounts and posts stay in Zernio.</p>
    </Section>
  )
}

export function SettingsView({ email, link }: { email: string; link: LinkInfo | null }) {
  return (
    <div className="max-w-2xl space-y-4">
      <Section title="Account">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 text-sm">
            Signed in as <b className="break-all">{email}</b>
          </p>
          <form action={signOut}>
            <Button type="submit" variant="secondary" size="sm">Log out</Button>
          </form>
        </div>
      </Section>

      <ZernioSection link={link} />

      <Section title="Appearance">
        <ThemeChoice />
      </Section>

      <Section title="Your data" hint="Rello keeps only what makes it work for you. It is never shared or sold, and your Zernio login is stored encrypted.">
        <ClearLibrary />
        <div className="space-y-2 border-t border-subtle pt-4">
          <h3 className="text-sm font-semibold">Delete my account</h3>
          <p className="text-sm text-muted">
            Removes your Rello account, your saved posts and history, and disconnects Zernio. Your accounts and posts in Zernio are not touched. This can’t be undone.
          </p>
          <ConfirmButton action={deleteMyAccount} fields={{}} label="Delete my account" question="Delete everything Rello has about you?" confirmLabel="Delete everything" danger />
        </div>
      </Section>
    </div>
  )
}
