/**
 * The social platforms Rello can connect and post to through Zernio, with what Compose needs to know about each.
 * No 'server-only': Compose (client) and the Accounts page (server) share it.
 *
 * Zernio supports more (Google Business, Discord, Slack, WhatsApp, Snapchat's closed beta...); these are the ones
 * Rello offers. An account of another platform that is already connected in Zernio still shows up, with its own name.
 */

export type ConnectablePlatform = {
  id: string
  label: string
  /** characters a post can hold (a caption, text, description) */
  limit: number
  /** the platform refuses a post without a picture or video */
  needsMedia: boolean
  /** Zernio can send direct messages here for comment-to-DM automations */
  dm: boolean
}

export const PLATFORMS: readonly ConnectablePlatform[] = [
  { id: 'instagram', label: 'Instagram', limit: 2200, needsMedia: true, dm: true },
  { id: 'facebook', label: 'Facebook', limit: 63206, needsMedia: false, dm: true },
  { id: 'tiktok', label: 'TikTok', limit: 2200, needsMedia: true, dm: false },
  { id: 'youtube', label: 'YouTube', limit: 5000, needsMedia: true, dm: false },
  { id: 'twitter', label: 'X', limit: 280, needsMedia: false, dm: false },
  { id: 'threads', label: 'Threads', limit: 500, needsMedia: false, dm: false },
  { id: 'linkedin', label: 'LinkedIn', limit: 3000, needsMedia: false, dm: false },
  { id: 'pinterest', label: 'Pinterest', limit: 500, needsMedia: true, dm: false },
  { id: 'bluesky', label: 'Bluesky', limit: 300, needsMedia: false, dm: false },
  { id: 'reddit', label: 'Reddit', limit: 40000, needsMedia: false, dm: false },
  { id: 'telegram', label: 'Telegram', limit: 4096, needsMedia: false, dm: false },
]

export const connectableIds = PLATFORMS.map((p) => p.id)

export const platformInfo = (id: string): ConnectablePlatform | undefined => PLATFORMS.find((p) => p.id === id)

/** "twitter" -> "X"; an unknown id is shown as it is, capitalised. */
export function platformLabel(id: string): string {
  const known = platformInfo(id)
  if (known) return known.label
  return id ? id.charAt(0).toUpperCase() + id.slice(1) : 'Account'
}
