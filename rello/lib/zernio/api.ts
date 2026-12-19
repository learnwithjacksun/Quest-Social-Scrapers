import 'server-only'
import { ZernioApiError } from '@zernio/node'
import { UserError } from '@/lib/errors'
import { zernioClient } from '@/lib/zernio/client'
import { getAccessToken, getLinkStatus } from '@/lib/zernio/link'

/**
 * The one way every Zernio feature (posts, accounts, inbox, automations, analytics) calls Zernio on behalf of the
 * signed-in person: checks they linked Zernio and approved the area, gets a working token (refreshing it when
 * needed), runs the call, and turns every failure into a short message with a `kind` the page can act on
 * (offer to relink, explain an add-on, back off). Logs the status and code only: never a body, token or header.
 */

export type Area = 'posts' | 'accounts' | 'analytics' | 'messaging' | 'automations'

export type ProblemKind =
  | 'not-linked' // never linked
  | 'expired' // linked, but Zernio revoked it or the refresh token ended
  | 'scope' // linked, but this area wasn't approved (or Zernio refused: 403)
  | 'addon' // needs a paid add-on on the person's Zernio plan
  | 'rate' // Zernio is rate limiting
  | 'invalid' // Zernio refused what was sent (the message says why)
  | 'failed' // anything else

export class ZernioProblem extends UserError {
  constructor(
    message: string,
    readonly kind: ProblemKind,
    readonly status?: number,
  ) {
    super(message)
  }
}

export type Zernio = ReturnType<typeof zernioClient>

const PROBLEM_TEXT: Record<ProblemKind, string> = {
  'not-linked': 'Link your Zernio account first.',
  expired: 'Your Zernio link has expired. Link it again.',
  scope: 'Rello wasn’t given permission for that. Link Zernio again and approve everything it asks for.',
  addon: 'This needs an add-on on your Zernio plan, or your Zernio billing needs attention.',
  rate: 'Zernio is busy right now. Try again in a minute.',
  invalid: 'Zernio didn’t accept that.',
  failed: 'Zernio didn’t answer just now. Try again in a minute.',
}

/** A problem from its kind alone, for when a cached answer carried the kind but not the message. */
export const problemOf = (kind: ProblemKind) => new ZernioProblem(PROBLEM_TEXT[kind], kind)

/** A read scope, or the write scope that includes it. With `write`, only the write scope counts. */
export const allowed = (scopes: readonly string[], area: Area, write = false): boolean =>
  scopes.includes(`${area}:write`) || (!write && scopes.includes(`${area}:read`))

const AREA_WORDS: Record<Area, string> = {
  posts: 'posts',
  accounts: 'accounts',
  analytics: 'analytics',
  messaging: 'comments and messages',
  automations: 'automations',
}

const clip = (text: string, max = 240) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** What went wrong with a Zernio call, as something the person can read. */
export function describeZernioError(error: unknown): ZernioProblem {
  if (error instanceof ZernioProblem) return error
  // a UserError thrown by Rello's own checks inside a Zernio call ("Reconnect that account first") is already worded for the person
  if (error instanceof UserError) return new ZernioProblem(clip(error.message), 'invalid')
  if (error instanceof ZernioApiError) {
    const status = error.statusCode
    const code = error.code ?? ''
    console.error(`[rello] Zernio call failed: ${status} ${code}`.trim())
    const body = (error.body ?? {}) as { requiresAddon?: boolean }
    if (status === 402 || body.requiresAddon || code === 'PAYMENT_REQUIRED' || code === 'workspace_billing_required') {
      return new ZernioProblem('This needs an add-on on your Zernio plan, or your Zernio billing needs attention.', 'addon', status)
    }
    if (status === 401) return new ZernioProblem('Your Zernio link has expired. Link it again.', 'expired', status)
    if (status === 403) return new ZernioProblem('Zernio didn’t allow that. Link Zernio again and approve everything Rello asks for.', 'scope', status)
    if (status === 404) return new ZernioProblem('Zernio couldn’t find that. It may have been removed.', 'invalid', status)
    if (status === 429) return new ZernioProblem('Zernio is busy right now. Try again in a minute.', 'rate', status)
    // Zernio explains what's wrong with what was sent ("Instagram needs an image or video"): that is for the person
    if (status === 400 || status === 409 || status === 422) {
      return new ZernioProblem(clip(error.message || 'Zernio didn’t accept that.'), 'invalid', status)
    }
    return new ZernioProblem('Zernio didn’t answer just now. Try again in a minute.', 'failed', status)
  }
  console.error('[rello] Zernio call failed:', error instanceof Error ? error.name : 'unknown')
  return new ZernioProblem('Zernio didn’t answer just now. Try again in a minute.', 'failed')
}

/**
 * Runs `fn` with a Zernio client acting as this person. Throws ZernioProblem (always, never a raw error).
 * `write` demands the write scope of the area (reading is enough otherwise).
 */
export async function withZernio<T>(email: string, area: Area, fn: (zernio: Zernio) => Promise<T>, write = false): Promise<T> {
  const link = await getLinkStatus(email)
  if (!link) throw new ZernioProblem('Link your Zernio account first.', 'not-linked')
  if (!allowed(link.scopes, area, write)) {
    throw new ZernioProblem(
      `Rello wasn’t given permission to ${write ? 'change' : 'see'} your ${AREA_WORDS[area]}. Link Zernio again and approve it.`,
      'scope',
    )
  }
  let token: string
  try {
    token = await getAccessToken(email)
  } catch (error) {
    // getAccessToken's own UserErrors: the link is gone (expired) or was never made
    if (error instanceof UserError) throw new ZernioProblem(error.message, /expired/i.test(error.message) ? 'expired' : 'not-linked')
    throw describeZernioError(error)
  }
  try {
    return await fn(zernioClient(token))
  } catch (error) {
    throw describeZernioError(error)
  }
}

/** A page's whole answer from Zernio, without throwing: the data, or the problem to show in its place. */
export type Loaded<T> = { state: 'ready'; data: T } | { state: 'blocked'; problem: ZernioProblem }

export async function loadZernio<T>(email: string, area: Area, fn: (zernio: Zernio) => Promise<T>, write = false): Promise<Loaded<T>> {
  try {
    return { state: 'ready', data: await withZernio(email, area, fn, write) }
  } catch (error) {
    return { state: 'blocked', problem: describeZernioError(error) }
  }
}

/** For a page that shows several sections: one failing leaves it null (and logged by describeZernioError), the rest still show. */
export async function section<T>(run: () => Promise<T>): Promise<{ data: T } | { error: ZernioProblem }> {
  try {
    return { data: await run() }
  } catch (error) {
    return { error: describeZernioError(error) }
  }
}

/** Where a page stands with Zernio, without throwing: for gates ("link Zernio to use this"). */
export type ZernioGate =
  | { state: 'ready'; scopes: string[] }
  | { state: 'not-linked' }
  | { state: 'scope'; missing: Area }

export async function zernioGate(email: string, area: Area, write = false): Promise<ZernioGate> {
  const link = await getLinkStatus(email)
  if (!link) return { state: 'not-linked' }
  return allowed(link.scopes, area, write) ? { state: 'ready', scopes: link.scopes } : { state: 'scope', missing: area }
}
