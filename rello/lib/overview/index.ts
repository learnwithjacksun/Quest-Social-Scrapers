import 'server-only'
import { UserError } from '@/lib/errors'
import { loadZernioOverview } from '@/lib/overview/zernio'
import { sampleOverview } from '@/lib/overview/sample'
import type { OverviewData } from '@/lib/overview/types'
import { getLinkStatus } from '@/lib/zernio/link'

/**
 * What the Overview shows for this person: their own Zernio numbers once linked, and clearly labelled
 * example numbers before that. A link that has stopped working goes back to the examples, with a note.
 */
export async function getOverview(email: string): Promise<OverviewData> {
  const link = await getLinkStatus(email)
  if (!link) return sampleOverview()

  try {
    return await loadZernioOverview(email, link.scopes)
  } catch (error) {
    // the link was revoked or has expired (getAccessToken says so and clears it): back to the examples, with the reason
    if (error instanceof UserError) return { ...sampleOverview(), reason: 'expired', notice: error.message }
    console.error('[rello] Overview failed:', error instanceof Error ? error.message : error)
    return {
      source: 'zernio',
      accounts: null,
      posts: null,
      notice: 'Zernio didn’t answer just now. Try again in a minute.',
    }
  }
}
