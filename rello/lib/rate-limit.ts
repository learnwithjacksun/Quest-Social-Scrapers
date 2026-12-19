import 'server-only'
import { UserError } from '@/lib/errors'

/**
 * A small per-person limiter in front of every scraper call. Rello shares ONE scraper API key between all its
 * people, so one person clicking around (or a script) must not use up everybody's allowance.
 *
 * In memory: it is per server instance, which is plenty to stop one person hammering one instance. (Behind several
 * instances the limit is per instance, i.e. a little looser, never stricter.)
 */

type Bucket = { start: number; used: number }
const g = globalThis as typeof globalThis & { _relloLimits?: Map<string, Bucket> }
const buckets = (g._relloLimits ??= new Map())

/** requests per window; the gateway itself also has plan limits, this is the per-person share */
export const SCRAPER_LIMIT = { max: 60, windowMs: 60_000 }

/**
 * Counts one use for `who`. Throws a UserError ("slow down") once they have used up the window.
 * `cost` lets a multi-platform search count once per platform it fans out to.
 */
export function takeScraperTurn(who: string, cost = 1, now = Date.now(), limit = SCRAPER_LIMIT): void {
  const bucket = buckets.get(who)
  if (!bucket || now - bucket.start >= limit.windowMs) {
    buckets.set(who, { start: now, used: cost })
    sweep(now, limit.windowMs)
    return
  }
  if (bucket.used + cost > limit.max) {
    const wait = Math.max(1, Math.ceil((bucket.start + limit.windowMs - now) / 1000))
    throw new UserError(`You’re going a little fast. Try again in ${wait} second${wait === 1 ? '' : 's'}.`)
  }
  bucket.used += cost
}

/** for the things a person does to their own Zernio account (answering comments and messages): a runaway click, not a budget */
export const WRITE_LIMIT = { max: 90, windowMs: 60_000 }
export const takeWriteTurn = (who: string, now = Date.now()) => takeScraperTurn(`write:${who}`, 1, now, WRITE_LIMIT)

/** keeps the map from growing forever: drops buckets whose window has passed */
function sweep(now: number, windowMs: number) {
  if (buckets.size < 500) return
  for (const [who, b] of buckets) if (now - b.start >= windowMs) buckets.delete(who)
}

/** for tests */
export function resetScraperLimits() {
  buckets.clear()
}
