import { revalidateTag } from 'next/cache'
import { type NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { appUrl } from '@/lib/env'
import { targetsTag } from '@/lib/publish/targets'
import { ZERNIO } from '@/lib/zernio/constants'
import { cancelAttempt, completeLink, LinkFailure } from '@/lib/zernio/link'
import type { ZernioLinkError } from '@/lib/zernio/constants'

/**
 * Zernio sends the person back here after they approve (or refuse) Rello:
 *   success:  ?code=...&state=...&iss=https://zernio.com
 *   refusal:  ?error=access_denied&state=...   (or another OAuth error)
 * Nothing in the query is trusted until `state` matches an attempt this signed-in person started.
 */
export async function GET(request: NextRequest) {
  // behind a proxy request.url can be the internal address, so prefer the configured public one
  const go = (path: string) => NextResponse.redirect(new URL(path, safeBase(request)))
  const fail = (reason: ZernioLinkError) => go(`/connect?error=${reason}`)

  const session = await getSession()
  if (!session) return go('/signup')

  const params = request.nextUrl.searchParams
  const state = params.get('state')
  const code = params.get('code')
  const error = params.get('error')
  const issuer = params.get('iss')

  // RFC 9207: if Zernio says who answered, it has to be Zernio
  if (issuer && issuer !== ZERNIO.issuer) return fail('failed')

  try {
    if (error || !code || !state) {
      // a refusal still carries our state: use it up so the attempt can't linger
      if (state) await cancelAttempt(session.email, state)
      return fail(error === 'access_denied' ? 'denied' : 'failed')
    }
    await completeLink(session.email, { code, state })
    // the "Post" buttons were told "not linked" a moment ago: forget that now (Route Handlers can't updateTag)
    revalidateTag(targetsTag(session.email), { expire: 0 })
    return go('/dashboard')
  } catch (e) {
    if (e instanceof LinkFailure) return fail(e.reason)
    console.error('[rello] Zernio callback failed:', e instanceof Error ? e.message : e)
    return fail('failed')
  }
}

function safeBase(request: NextRequest): string {
  try {
    return appUrl() ?? request.url
  } catch {
    return request.url
  }
}
