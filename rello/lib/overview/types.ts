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
  /** whether there is a working Zernio link behind these numbers; without one both sections are null and nothing is made up */
  link: 'linked' | 'not-linked' | 'expired'
  /** something the person should know (a section that failed) */
  notice?: string
  accounts: Account[] | null
  posts: Posts | null
}
