import type { Account, OverviewData } from '@/lib/overview/types'

/**
 * Example numbers for the Overview, shown until someone links Zernio (the page says so, loudly).
 * Fixed values, so a refresh shows the same picture. Only the scheduled times move, with the clock.
 */

const HOUR = 3_600_000

export function sampleOverview(now = Date.now()): OverviewData {
  const accounts: Account[] = [
    { id: 's1', platform: 'instagram', name: 'Rello Studio', handle: 'rello.studio', followers: 5420 },
    { id: 's2', platform: 'tiktok', name: 'Rello Studio', handle: 'rellostudio', followers: 4180 },
    { id: 's3', platform: 'youtube', name: 'Rello Studio', followers: 1860 },
    { id: 's4', platform: 'twitter', name: 'Rello Studio', handle: 'rellostudio', followers: 780 },
    { id: 's5', platform: 'threads', name: 'Rello Studio', handle: 'rello.studio', followers: 240 },
  ]

  // on the hour, from the next one on
  const at = (hours: number) => new Date(Math.ceil((now + hours * HOUR) / HOUR) * HOUR).toISOString()

  return {
    source: 'sample',
    reason: 'not-linked',
    accounts,
    posts: {
      scheduled: 12,
      published: 48,
      upcoming: [
        { id: 'p1', text: 'Behind the scenes of launch week: what we shipped and what broke', scheduledFor: at(5), platforms: ['instagram', 'tiktok'] },
        { id: 'p2', text: '5 tips to plan a month of content in one afternoon', scheduledFor: at(29), platforms: ['twitter', 'threads'] },
        { id: 'p3', text: 'New video: how we grew from 0 to 10k followers in 90 days', scheduledFor: at(53), platforms: ['youtube'] },
        { id: 'p4', text: 'Friday poll: which feature should we build next?', scheduledFor: at(77), platforms: ['twitter', 'threads', 'instagram'] },
        { id: 'p5', text: 'Weekend reading list for creators', scheduledFor: at(101), platforms: ['threads'] },
      ],
    },
  }
}
