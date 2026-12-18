import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'
import { ZernioMark } from '@/components/zernio-mark'
import { getSession } from '@/lib/auth/session'
import { getLinkStatus } from '@/lib/zernio/link'

/**
 * One compact line above Settings: a button to link Zernio (optional: it is only for publishing and your own numbers), or a quiet note that it is linked.
 * It reads the session, so the layout puts it inside <Suspense>. It never redirects (the menu does that) and
 * shows nothing when it can't tell, rather than a wrong answer.
 */
export async function SidebarZernio() {
  const session = await getSession()
  if (!session) return null

  let link: Awaited<ReturnType<typeof getLinkStatus>>
  try {
    link = await getLinkStatus(session.email)
  } catch {
    return null
  }

  if (link) {
    const who = link.zernioEmail ?? link.zernioName
    return (
      <p className="flex items-center gap-2.5 px-3 py-1 text-sm font-medium text-muted" title={who ? `Linked as ${who}` : undefined}>
        <Icon icon={CheckmarkCircle02Icon} size={18} className="shrink-0 text-brand-text" />
        Zernio linked
      </p>
    )
  }

  return (
    <Link
      href="/connect"
      title="Link your Zernio account to schedule posts and see your own numbers"
      className={buttonClass('zernio', 'sm', 'w-full')}
    >
      <ZernioMark size={16} />
      Link Zernio
    </Link>
  )
}
