/** Number and date formatting for the Overview. Dates are YYYY-MM-DD (UTC): shown as they are, never shifted by the viewer's timezone. */

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const whole = new Intl.NumberFormat('en')
const day = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** 1,240 -> "1.2K". Small numbers stay whole. */
export const formatCompact = (n: number) => (Math.abs(n) < 1000 ? String(Math.round(n)) : compact.format(n))

export const formatInt = (n: number) => whole.format(Math.round(n))

export const formatPercent = (n: number, digits = 1) => `${n.toFixed(digits)}%`

/** "Dec 3", from "2026-12-03" or a full ISO time (read in UTC). */
export function formatDay(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso)
  return Number.isNaN(d.getTime()) ? '' : day.format(d)
}

/** The change from `previous` to `current`, as a percent. Undefined when there is nothing to compare against. */
export function pctChange(current: number, previous: number | undefined): number | undefined {
  if (previous === undefined || previous <= 0) return undefined
  return ((current - previous) / previous) * 100
}

const PLATFORM_NAMES: Record<string, string> = {
  twitter: 'X',
  x: 'X',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  instagram: 'Instagram',
  threads: 'Threads',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  pinterest: 'Pinterest',
  reddit: 'Reddit',
  bluesky: 'Bluesky',
  googlebusiness: 'Google Business',
  telegram: 'Telegram',
  snapchat: 'Snapchat',
}

/** "twitter" -> "X". Unknown platforms are shown capitalised. */
export const platformName = (platform: string) =>
  PLATFORM_NAMES[platform] ?? (platform ? platform.charAt(0).toUpperCase() + platform.slice(1) : 'Unknown')
