import { revalidateTag } from 'next/cache'
import { type NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { appUrl } from '@/lib/env'
import { targetsTag } from '@/lib/publish/targets'
import { connectableIds } from '@/lib/zernio/platforms'

/**
 * Where Zernio sends a person back to after they connect (or fail to connect) a social account. It does one small
 * thing, forgetting Rello's cached "where can I post" answer, then sends them on to the Accounts page.
 * Nothing in the query is trusted: only a known platform name and a short error code are passed on.
 */
export async function GET(request: NextRequest) {
  let base: string = request.url
  try {
    base = appUrl() ?? request.url
  } catch {
    // a bad APP_URL setting: fall back to the address the request came to
  }
  const go = (query: string) => NextResponse.redirect(new URL(`/dashboard/accounts${query}`, base))

  const session = await getSession()
  if (!session) return NextResponse.redirect(new URL('/signup', base))

  revalidateTag(targetsTag(session.email), { expire: 0 })

  const params = request.nextUrl.searchParams
  const error = params.get('error')
  if (error) return go(`?problem=${/^[a-z_]{1,40}$/.test(error) ? 'denied' : 'failed'}`)
  const platform = params.get('connected') ?? params.get('platform')
  return go(platform && connectableIds.includes(platform) ? `?connected=${platform}` : '?connected=1')
}
