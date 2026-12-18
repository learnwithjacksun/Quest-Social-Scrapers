import { redirect } from 'next/navigation'
import { UserMenu, type ZernioState } from '@/components/dashboard/user-menu'
import { getSession } from '@/lib/auth/session'
import { getLinkStatus } from '@/lib/zernio/link'

/**
 * Who is signed in, for the menu. Reads the session, so with Cache Components it goes inside <Suspense>
 * (the layout does that): the rest of the dashboard stays static and this streams in.
 * proxy.ts only checks that a cookie exists; this is the check that counts, so a stale cookie ends up at /signup.
 */
export async function UserMenuLoader() {
  const session = await getSession()
  if (!session) redirect('/signup')

  let zernio: ZernioState | undefined
  try {
    const link = await getLinkStatus(session.email)
    zernio = link ? { linked: true, account: link.zernioEmail ?? link.zernioName } : { linked: false }
  } catch (error) {
    // the menu is still useful (Sign out!) without its Zernio row
    console.error('[rello] could not read the Zernio link:', error instanceof Error ? error.message : error)
  }

  return <UserMenu email={session.email} zernio={zernio} />
}
