'use server'

import { updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { destroySession, getSession } from '@/lib/auth/session'
import { collections } from '@/lib/db'
import { takeWriteTurn } from '@/lib/rate-limit'
import { targetsTag } from '@/lib/publish/targets'
import { unlink } from '@/lib/zernio/link'

/**
 * Settings: two things that end a relationship, each a form that redirects (so it works without JavaScript) and says
 * what happened through a short code in the address.
 */

async function who(): Promise<string> {
  const session = await getSession()
  if (!session) redirect('/signup')
  return session.email
}

/** "Disconnect Zernio": forgets the link here and ends Rello's access at Zernio. Posts and accounts in Zernio are untouched. */
export async function unlinkFromSettings(): Promise<void> {
  const email = await who()
  let failed = false
  try {
    await unlink(email)
    updateTag(targetsTag(email))
  } catch (error) {
    failed = true
    console.error('[rello] could not unlink Zernio:', error instanceof Error ? error.name : 'unknown')
  }
  redirect(failed ? '/dashboard/settings?problem=failed' : '/dashboard/settings?done=unlinked')
}

/**
 * "Delete my account": everything Rello holds about this person, then signs them out. The Zernio link is revoked at
 * Zernio first (best effort); what is in Zernio itself (accounts, posts) stays, as it was never Rello's.
 */
export async function deleteMyAccount(): Promise<void> {
  const email = await who()
  let failed = false
  try {
    takeWriteTurn(email)
    await unlink(email)
    const c = await collections()
    await Promise.all([
      c.savedItems.deleteMany({ email }),
      c.searchHistory.deleteMany({ email }),
      c.downloadHistory.deleteMany({ email }),
      c.zernioAuth.deleteMany({ email }),
      c.zernioLinks.deleteMany({ email }),
      c.codes.deleteMany({ email }),
      c.sessions.deleteMany({ email }),
    ])
    await c.users.deleteOne({ email })
    updateTag(targetsTag(email))
    await destroySession()
  } catch (error) {
    failed = true
    console.error('[rello] could not delete an account:', error instanceof Error ? error.name : 'unknown')
  }
  redirect(failed ? '/dashboard/settings?problem=failed' : '/')
}
