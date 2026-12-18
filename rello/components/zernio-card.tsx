import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
import { ZernioLinkButton } from '@/components/zernio-link-button'
import { ZernioMark } from '@/components/zernio-mark'
import { startZernioLink, unlinkZernio } from '@/lib/zernio/actions'
import { getLinkStatus } from '@/lib/zernio/link'

/** The dashboard's view of the Zernio link: what is linked, or an invitation to link it. */
export async function ZernioCard({ email }: { email: string }) {
  const link = await getLinkStatus(email)

  if (!link) {
    return (
      <Card className="space-y-4 p-6 sm:p-8">
        <div>
          <h2 className="text-lg font-bold">Link Zernio</h2>
          <p className="mt-1 text-muted">
            Optional, but needed for publishing and scheduling your posts. Rello does that through your Zernio account.
          </p>
        </div>
        <Link href="/connect" className={buttonClass('zernio', 'md', 'w-full sm:w-auto')}>
          <ZernioMark />
          Link Zernio
        </Link>
      </Card>
    )
  }

  return (
    <Card className="space-y-4 p-6 sm:p-8">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Icon icon={CheckmarkCircle02Icon} size={22} className="text-brand-text" />
          Zernio is linked
        </h2>
        <p className="mt-1 text-muted">
          {link.zernioEmail || link.zernioName ? (
            <>
              Linked as <b className="break-all text-ink">{link.zernioEmail ?? link.zernioName}</b>.
            </>
          ) : (
            'Your Zernio account is linked.'
          )}{' '}
          {link.canPublish
            ? 'Rello can publish and schedule posts for you.'
            : 'You didn’t allow Rello to create posts, so publishing and scheduling stay off. Link again to change that.'}
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        {!link.canPublish && (
          <form action={startZernioLink} className="contents">
            <ZernioLinkButton>Link again</ZernioLinkButton>
          </form>
        )}
        <form action={unlinkZernio} className="contents">
          <Button type="submit" variant="secondary" className="w-full sm:w-auto">
            Disconnect
          </Button>
        </form>
      </div>
    </Card>
  )
}
