import { z } from 'zod'
import { getSession } from '@/lib/auth/session'
import { isSameOrigin } from '@/lib/auth/origin'
import { UserError } from '@/lib/errors'
import { publishFromDownload } from '@/lib/publish/from-download'
import { ZernioProblem } from '@/lib/zernio/api'

/**
 * POST /api/publish/from-download: "Post this download" on the Downloads page. Downloads the file from the scraper,
 * uploads it to the person's Zernio, and creates the post. One request, so it can take a while for a big video.
 */

const body = z.object({
  url: z.string().min(1).max(2048),
  item: z.number().int().min(0).max(99),
  quality: z.string().max(50).optional(),
  accountIds: z.array(z.string().min(1).max(64)).min(1).max(10),
  caption: z.string().max(5000),
  scheduledFor: z.iso.datetime({ offset: true }).optional(),
  timezone: z.string().max(64).optional(),
  rightsConfirmed: z.boolean(),
  idempotencyKey: z.string().min(8).max(100),
})

const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return fail('That request didn’t come from Rello.', 403)
  const session = await getSession()
  if (!session) return fail('Sign in again to continue.', 401)

  const length = Number(request.headers.get('content-length') ?? 0)
  if (length > 20_000) return fail('That request is too large.', 413)
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return fail('Something in that request isn’t valid.', 400)

  try {
    const result = await publishFromDownload(session.email, parsed.data)
    return Response.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    if (error instanceof ZernioProblem) return fail(error.message, error.kind === 'rate' ? 429 : error.kind === 'invalid' ? 400 : 502)
    if (error instanceof UserError) return fail(error.message, 400)
    console.error('[rello] publish from download failed:', error instanceof Error ? error.name : 'unknown')
    return fail('That didn’t work. Try again in a minute.', 500)
  }
}
