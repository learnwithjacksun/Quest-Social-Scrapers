'use server'

import { updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth/session'
import { ConfigError } from '@/lib/errors'
import { targetsTag } from '@/lib/publish/targets'
import { beginLink, unlink } from '@/lib/zernio/link'
import type { ZernioLinkError } from '@/lib/zernio/constants'

/** "Link Zernio": sends the signed-in person to Zernio to approve Rello. Comes back through /api/zernio/callback. */
export async function startZernioLink() {
  const session = await getSession()
  if (!session) redirect('/signup')

  let url: string | undefined
  let failure: ZernioLinkError = 'failed'
  try {
    url = await beginLink(session.email)
  } catch (error) {
    if (error instanceof ConfigError) failure = 'config'
    console.error('[rello] could not start linking Zernio:', error instanceof Error ? error.message : error)
  }
  // redirect() works by throwing, so it stays outside the try
  redirect(url ?? `/connect?error=${failure}`)
}

/** "Disconnect": forgets the link and ends Rello's access at Zernio. */
export async function unlinkZernio() {
  const session = await getSession()
  if (!session) redirect('/signup')
  await unlink(session.email)
  updateTag(targetsTag(session.email))
  redirect('/dashboard')
}
