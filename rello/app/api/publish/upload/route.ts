import { isMediaType, MAX_PROXY_BYTES } from '@/lib/publish/media-types'
import { fail, failure, guard, ok } from '@/lib/publish/route'
import { uploadStreamToZernio } from '@/lib/publish/upload'

/**
 * POST /api/publish/upload: the fallback for Compose when the browser can't send a file straight to Zernio's storage.
 * The request body is the file itself (Content-Type = its media type, Content-Length required); Rello passes it on to
 * Zernio without keeping it. Small files only: anything bigger should go straight from the browser.
 */
export async function POST(request: Request) {
  const who = await guard(request)
  if (who instanceof Response) return who

  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? ''
  if (!isMediaType(contentType)) return fail('That file type can’t be posted.', 400)
  const size = Number(request.headers.get('content-length'))
  if (!Number.isInteger(size) || size <= 0) return fail('The file’s size is missing.', 411)
  if (size > MAX_PROXY_BYTES) return fail('That file is too large to send this way.', 413)
  if (!request.body) return fail('The file is missing.', 400)

  try {
    const uploaded = await uploadStreamToZernio(who.email, { contentType, size, body: request.body })
    return ok({ publicUrl: uploaded.publicUrl, type: uploaded.type })
  } catch (error) {
    return failure(error, 'media upload')
  }
}
