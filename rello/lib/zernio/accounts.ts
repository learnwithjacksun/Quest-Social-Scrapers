import 'server-only'
import type { Zernio } from '@/lib/zernio/api'

/** A connected social account, as the Accounts page, Compose and the "Post" gate need it. */
export type ConnectedAccount = {
  id: string
  /** Zernio's platform id, e.g. "instagram", "twitter" */
  platform: string
  name: string
  handle?: string
  avatar?: string
  url?: string
  /** Only reported with Zernio's analytics add-on */
  followers?: number
  /** the person has to connect it again (token ended or revoked) */
  needsReconnect: boolean
  /** turned off in Zernio */
  disabled: boolean
}

type RawAccount = {
  _id?: string
  platform?: string
  username?: string
  displayName?: string
  profilePicture?: string | null
  profileUrl?: string
  followersCount?: number
  isActive?: boolean
  needsReconnection?: boolean
  enabled?: boolean
}
type RawAccounts = { accounts?: RawAccount[]; hasAnalyticsAccess?: boolean }

export type AccountList = { accounts: ConnectedAccount[]; hasAnalytics: boolean }

export async function listConnectedAccounts(zernio: Zernio): Promise<AccountList> {
  const res = (await zernio.accounts.listAccounts({ query: { category: 'social' } })).data as RawAccounts | undefined
  const accounts = (res?.accounts ?? []).flatMap((a): ConnectedAccount[] => {
    if (!a._id || !a.platform) return []
    return [
      {
        id: a._id,
        platform: a.platform,
        name: a.displayName || a.username || a.platform,
        handle: a.username ? a.username.replace(/^@/, '') : undefined,
        avatar: a.profilePicture || undefined,
        url: a.profileUrl,
        followers: typeof a.followersCount === 'number' ? a.followersCount : undefined,
        needsReconnect: a.needsReconnection === true || a.isActive === false,
        disabled: a.enabled === false,
      },
    ]
  })
  return { accounts, hasAnalytics: res?.hasAnalyticsAccess === true }
}
