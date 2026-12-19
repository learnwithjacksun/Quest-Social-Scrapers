import 'server-only'
import { isAxiosError } from 'axios'
import { UserError } from '@/lib/errors'
import { takeScraperTurn } from '@/lib/rate-limit'
import { getScraper } from '@/lib/scraper'

/**
 * One way in to the scraper gateway for everything in lib/explore: counts the person's turn (Rello shares one
 * API key), calls with that key, and turns every failure into a short message that is safe to show.
 * The raw error, which can carry request headers, is never logged or returned: only a status and a code are.
 */

export class GatewayError extends UserError {
  constructor(
    message: string,
    readonly code: string,
    readonly status?: number,
  ) {
    super(message)
  }
}

type Params = Record<string, string | number | boolean | undefined | null>

const clip = (text: string, max = 200) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** What the gateway said went wrong, in words for the person. `message` is the gateway's own, only used where it is meant for people. */
export function describeGatewayFailure(status: number | undefined, code: string | undefined, message: string | undefined): string {
  switch (code) {
    case 'bad_request':
    case 'not_supported':
    case 'not_found':
      return clip(message || 'Nothing was found for that.')
    case 'rate_limited':
      return 'The scraper is busy right now. Try again in a moment.'
    case 'upstream_timeout':
      return 'That took too long. Try again in a moment.'
    case 'too_large':
      return 'That file is too large to download.'
    case 'platform_blocked':
    case 'upstream_error':
    case 'scraper_unavailable':
    case 'service_unavailable':
      return 'The platform didn’t answer just now. Try again in a minute.'
  }
  if (status === 404) return 'Nothing was found for that.'
  if (status === 429) return 'The scraper is busy right now. Try again in a moment.'
  if (status === 504 || status === 408) return 'That took too long. Try again in a moment.'
  // 401/403 (the server's own key is wrong), 5xx, or no answer at all: the person can't fix these
  return 'Rello can’t reach the scraper right now. Try again in a minute.'
}

/** GET `path` on the gateway for the person `who` (their email). `cost` = how many scraper calls this fans out to. */
export async function gw<T = unknown>(who: string, path: string, params: Params = {}, cost = 1): Promise<T> {
  takeScraperTurn(who, cost)
  const query: Record<string, string> = {}
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    query[key] = String(value)
  }
  try {
    const res = await getScraper().get<T>(path, { params: query })
    return res.data
  } catch (error) {
    if (isAxiosError(error)) {
      const body = error.response?.data as { error?: { code?: string; message?: string } } | undefined
      const status = error.response?.status
      const code = body?.error?.code ?? error.code
      // status and code only: nothing from the request (it holds the API key) goes to the log
      console.error(`[rello] scraper ${path} failed: ${status ?? 'no answer'} ${code ?? ''}`.trim())
      throw new GatewayError(describeGatewayFailure(status, body?.error?.code, body?.error?.message), code ?? 'unknown', status)
    }
    if (error instanceof UserError) throw error
    console.error(`[rello] scraper ${path} failed:`, error instanceof Error ? error.name : 'unknown')
    throw new GatewayError('Rello can’t reach the scraper right now. Try again in a minute.', 'unknown')
  }
}

/** For fan-outs: the message to show for one platform that failed. */
export const failureMessage = (error: unknown): string =>
  error instanceof UserError ? error.message : 'That platform didn’t answer just now. Try again in a minute.'
