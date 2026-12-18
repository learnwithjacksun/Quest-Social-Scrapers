/** What the Overview page shows. Each section is null when it couldn't be loaded, so one failure doesn't blank the page. */

export type Account = {
  id: string
  platform: string
  name: string
  handle?: string
  /** undefined when Zernio doesn't report it (it only does for accounts with the analytics add-on) */
  followers?: number
}

export type ScheduledPost = { id: string; text: string; /** ISO 8601 */ scheduledFor: string; platforms: string[] }

export type Posts = { scheduled: number; published: number; upcoming: ScheduledPost[] }

export type OverviewData = {
  /** 'sample' is made-up example data, shown until the person links Zernio */
  source: 'zernio' | 'sample'
  /** why sample data is showing */
  reason?: 'not-linked' | 'expired'
  /** something the person should know (a link that expired, a section that failed) */
  notice?: string
  accounts: Account[] | null
  posts: Posts | null
}
