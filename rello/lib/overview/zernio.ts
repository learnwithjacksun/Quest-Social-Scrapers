import 'server-only'
import { ZernioApiError } from '@zernio/node'
import { zernioClient } from '@/lib/zernio/client'
import { getAccessToken } from '@/lib/zernio/link'
import type { Account, OverviewData, Posts } from '@/lib/overview/types'

/** The Overview's numbers from the signed-in person's own Zernio account (through their OAuth token). */

type Zernio = ReturnType<typeof zernioClient>

/** a read scope, or the write scope that includes it */
const allowed = (scopes: string[], area: string) => scopes.includes(`${area}:read`) || scopes.includes(`${area}:write`)

// What is read from Zernio's answers (the SDK types them loosely, so the parts used are spelled out here)
type RawAccounts = {
  accounts?: { _id: string; platform: string; displayName?: string | null; username?: string | null; followersCount?: number | null }[]
}
type RawPosts = {
  posts?: { _id?: string; title?: string | null; content?: string | null; scheduledFor?: string; platforms?: { platform?: string; scheduledFor?: string }[] }[]
  pagination?: { total?: number }
}

async function loadAccounts(zernio: Zernio): Promise<Account[]> {
  const res = await zernio.accounts.listAccounts({ query: { category: 'social' } })
  return ((res.data as RawAccounts | undefined)?.accounts ?? []).map((a) => ({
    id: a._id,
    platform: a.platform,
    name: a.displayName || a.username || a.platform,
    handle: a.username ? a.username.replace(/^@/, '') : undefined,
    // Zernio only reports followers to accounts with its analytics add-on
    followers: typeof a.followersCount === 'number' ? a.followersCount : undefined,
  }))
}

async function loadPosts(zernio: Zernio): Promise<Posts> {
  const [scheduled, published] = await Promise.all([
    zernio.posts.listPosts({ query: { status: 'scheduled', sortBy: 'scheduled-asc', limit: 5, view: 'summary' } }),
    // one row is enough: only the total is wanted
    zernio.posts.listPosts({ query: { status: 'published', limit: 1, view: 'summary' } }),
  ])
  const next = scheduled.data as RawPosts | undefined
  const upcoming = (next?.posts ?? []).flatMap((p) => {
    const when = p.scheduledFor ?? p.platforms?.find((t) => t.scheduledFor)?.scheduledFor
    if (!when || !p._id) return []
    const platforms = [...new Set((p.platforms ?? []).map((t) => t.platform).filter((x): x is string => !!x))]
    return [{ id: p._id, text: p.content ?? p.title ?? '', scheduledFor: when, platforms }]
  })
  return {
    scheduled: next?.pagination?.total ?? upcoming.length,
    published: (published.data as RawPosts | undefined)?.pagination?.total ?? 0,
    upcoming,
  }
}

/** One section failing leaves it null and is logged (status and code only: nothing secret), the other still shows. */
async function section<T>(name: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run()
  } catch (error) {
    const why = error instanceof ZernioApiError ? `${error.statusCode} ${error.code ?? ''}`.trim() : error instanceof Error ? error.message : String(error)
    console.error(`[rello] Overview: could not load ${name} from Zernio: ${why}`)
    return null
  }
}

/**
 * Throws a UserError (from getAccessToken) if the link is gone or has expired.
 * A section that Rello wasn't granted access to isn't asked for, and comes back null.
 */
export async function loadZernioOverview(email: string, scopes: string[]): Promise<OverviewData> {
  const zernio = zernioClient(await getAccessToken(email))

  const [accounts, posts] = await Promise.all([
    allowed(scopes, 'accounts') ? section('accounts', () => loadAccounts(zernio)) : null,
    allowed(scopes, 'posts') ? section('posts', () => loadPosts(zernio)) : null,
  ])

  return {
    source: 'zernio',
    accounts,
    posts,
    notice: !accounts && !posts ? 'Zernio didn’t return your data just now. Try again in a minute.' : undefined,
  }
}
