import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { getLinkStatus } from '@/lib/zernio/link'
import { allowed, withZernio, type ProblemKind } from '@/lib/zernio/api'
import { listConnectedAccounts, type ConnectedAccount } from '@/lib/zernio/accounts'

/**
 * Where the person can post: their connected, working social accounts. This one answer drives every "Post" button
 * (shown only when `canPost`), and the account pickers in Compose and Downloads.
 *
 * Kept for a minute per person, and dropped at once (updateTag) when they connect or disconnect an account or
 * unlink Zernio. Failures come back as a value, not a throw: a thrown error loses its class crossing the cache.
 */

export type PublishTargets = {
  /** linked, allowed to post, and at least one account that can take a post */
  canPost: boolean
  accounts: ConnectedAccount[]
  /** why not, when it isn't a plain "no accounts yet" */
  reason?: ProblemKind
}

export const targetsTag = (email: string) => `zernio-accounts:${email}`

export async function getPublishTargets(email: string): Promise<PublishTargets> {
  'use cache'
  cacheTag(targetsTag(email))
  const none = (reason?: ProblemKind): PublishTargets => ({ canPost: false, accounts: [], reason })
  const link = await getLinkStatus(email)
  if (!link) {
    cacheLife({ stale: 30, revalidate: 30, expire: 120 })
    return none('not-linked')
  }
  if (!allowed(link.scopes, 'posts', true) || !allowed(link.scopes, 'accounts')) {
    cacheLife({ stale: 30, revalidate: 60, expire: 300 })
    return none('scope')
  }
  try {
    const { accounts } = await withZernio(email, 'accounts', listConnectedAccounts)
    const usable = accounts.filter((a) => !a.needsReconnect && !a.disabled)
    cacheLife({ stale: 30, revalidate: 60, expire: 300 })
    return { canPost: usable.length > 0, accounts }
  } catch (error) {
    cacheLife('seconds')
    return none(error instanceof Error && 'kind' in error ? (error.kind as ProblemKind) : 'failed')
  }
}
