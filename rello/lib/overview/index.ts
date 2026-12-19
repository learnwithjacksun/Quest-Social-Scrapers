import 'server-only'
import { UserError } from '@/lib/errors'
import { loadZernioOverview } from '@/lib/overview/zernio'
import type { OverviewData } from '@/lib/overview/types'
import { getLinkStatus } from '@/lib/zernio/link'

/**
 * What the Overview shows for this person: their own Zernio numbers once linked. Before that, or when the link has
 * stopped working, there are no numbers at all (nothing is made up), only the reason.
 */
export async function getOverview(email: string): Promise<OverviewData> {
  const link = await getLinkStatus(email)
  if (!link) return { link: 'not-linked', accounts: null, posts: null }

  try {
    return await loadZernioOverview(email, link.scopes)
  } catch (error) {
    // the link was revoked or has expired (getAccessToken says so and clears it)
    if (error instanceof UserError) return { link: 'expired', accounts: null, posts: null }
    console.error('[rello] Overview failed:', error instanceof Error ? error.message : error)
    return {
      link: 'linked',
      accounts: null,
      posts: null,
      notice: 'Zernio didn’t answer just now. Try again in a minute.',
    }
  }
}
