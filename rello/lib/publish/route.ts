import 'server-only'
import { getSession } from '@/lib/auth/session'
import { isSameOrigin } from '@/lib/auth/origin'
import { UserError } from '@/lib/errors'
import { ZernioProblem } from '@/lib/zernio/api'

/** What every JSON route handler under /api/publish does first and last, so they all answer the same way. */

const NO_STORE = { 'Cache-Control': 'no-store' }

export const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status, headers: NO_STORE })
export const ok = (body: Record<string, unknown>) => Response.json({ ok: true, ...body }, { headers: NO_STORE })

/**
 * Route Handlers get no CSRF protection of their own (unlike Server Actions), so: only requests from Rello's own
 * pages (the Origin header), and only for a signed-in person. Returns who, or the response to send back.
 */
export async function guard(request: Request): Promise<{ email: string } | Response> {
  if (!isSameOrigin(request)) return fail('That request didn’t come from Rello.', 403)
  const session = await getSession()
  if (!session) return fail('Sign in again to continue.', 401)
  return { email: session.email }
}

/** The JSON body, or null when it is missing, malformed or larger than `max` bytes (counted as it arrives, not trusted from a header). */
export async function readJson(request: Request, max: number): Promise<unknown | null> {
  if (Number(request.headers.get('content-length') ?? 0) > max || !request.body) return null
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return null
  }
}

/** A thrown error as a response: Zernio's own explanation when it gave one, a plain message for Rello's, a generic one otherwise. */
export function failure(error: unknown, what: string): Response {
  if (error instanceof ZernioProblem) return fail(error.message, error.kind === 'rate' ? 429 : error.kind === 'invalid' ? 400 : 502)
  if (error instanceof UserError) return fail(error.message, 400)
  console.error(`[rello] ${what} failed:`, error instanceof Error ? error.name : 'unknown')
  return fail('That didn’t work. Try again in a minute.', 500)
}
