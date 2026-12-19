import { z } from 'zod'
import { isMediaType, kindOfType, maxBytesFor } from '@/lib/publish/media-types'
import { fail, failure, guard, ok, readJson } from '@/lib/publish/route'
import { presignUpload } from '@/lib/publish/upload'

/**
 * POST /api/publish/presign: "where can I put this file?" Compose asks for it, then sends the file itself straight from
 * the browser to Zernio's storage (so a big video never passes through Rello). Only the kind and size are checked here.
 */

const body = z.object({ contentType: z.string().max(60), size: z.number().int().positive() })

export async function POST(request: Request) {
  const who = await guard(request)
  if (who instanceof Response) return who
  const parsed = body.safeParse(await readJson(request, 2_000))
  if (!parsed.success || !isMediaType(parsed.data.contentType)) return fail('That file type can’t be posted.', 400)
  const { contentType, size } = parsed.data
  if (size > maxBytesFor(contentType)) return fail('That file is too large.', 413)

  try {
    const { uploadUrl, publicUrl } = await presignUpload(who.email, { contentType, size })
    return ok({ uploadUrl, publicUrl, type: kindOfType(contentType) })
  } catch (error) {
    return failure(error, 'media presign')
  }
}
