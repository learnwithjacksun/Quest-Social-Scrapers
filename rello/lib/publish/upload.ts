import 'server-only'
import { UserError } from '@/lib/errors'
import { isGatewayDownload } from '@/lib/explore/media'
import { isMediaType, kindOfType, MEDIA_EXTENSIONS, type MediaType } from '@/lib/publish/media-types'
import { withZernio } from '@/lib/zernio/api'

/**
 * Moves a file into Zernio's media storage, so a post can use it. Three ways in:
 *
 *   a downloaded clip:  gateway (signed link) --stream--> Rello --stream--> Zernio (presigned upload)
 *   a file from Compose, straight from the browser: Rello only hands out the presigned address (presignUpload)
 *   a file from Compose, through Rello (a browser that can't reach Zernio's storage): request --stream--> Rello --stream--> Zernio
 *
 * Rello never writes a file to disk, and when the size is known never holds it in memory either.
 * Every address is pinned: the gateway link must be on the scraper's own host, and the upload address must be
 * https. Redirects are refused on both.
 */

/** the biggest file Rello will hold in memory when the gateway doesn't say its size (it then has to be counted) */
const MAX_UNSIZED_BYTES = 256 * 1024 * 1024
const TRANSFER_TIMEOUT_MS = 10 * 60_000

export type UploadedMedia = { publicUrl: string; type: 'image' | 'video'; contentType: string; bytes: number }
export type Presigned = { uploadUrl: string; publicUrl: string }

/** Asks Zernio for a place to put one file (an address to PUT to, and the public address the post will use). */
export async function presignUpload(email: string, file: { contentType: MediaType; size: number; filename?: string }): Promise<Presigned> {
  const filename = file.filename ?? `rello-${Date.now().toString(36)}.${MEDIA_EXTENSIONS[file.contentType]}`
  const presigned = await withZernio(
    email,
    'posts',
    async (zernio) =>
      (await zernio.media.getMediaPresignedUrl({ body: { filename, contentType: file.contentType, size: file.size } })).data as
        | { uploadUrl?: string; publicUrl?: string }
        | undefined,
    true,
  )
  const uploadUrl = presigned?.uploadUrl
  const publicUrl = presigned?.publicUrl
  if (!uploadUrl?.startsWith('https://') || !publicUrl?.startsWith('https://')) throw new UserError('Zernio didn’t accept the upload. Try again in a minute.')
  return { uploadUrl, publicUrl }
}

/** The PUT to a presigned address. A streamed body must say its size and that it is half-duplex. */
async function putFile(uploadUrl: string, contentType: string, size: number, body: BodyInit): Promise<void> {
  const put = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType, 'Content-Length': String(size) },
    body,
    duplex: 'half',
    redirect: 'error',
    signal: AbortSignal.timeout(TRANSFER_TIMEOUT_MS),
  } as RequestInit).catch(() => null)
  if (!put || !put.ok) throw new UserError('Zernio didn’t accept the file. Try again in a minute.')
}

export async function uploadDownloadToZernio(email: string, downloadUrl: string, kind: 'image' | 'video'): Promise<UploadedMedia> {
  if (!isGatewayDownload(downloadUrl)) throw new UserError('That download link isn’t valid.')

  const source = await fetch(downloadUrl, { redirect: 'error', signal: AbortSignal.timeout(TRANSFER_TIMEOUT_MS) }).catch(() => null)
  if (!source || !source.ok || !source.body) throw new UserError('The file couldn’t be downloaded. The link may have expired: look it up again.')

  const declared = source.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? ''
  const contentType: MediaType = isMediaType(declared) ? declared : kind === 'image' ? 'image/jpeg' : 'video/mp4'
  if (kindOfType(contentType) !== kind) throw new UserError('That file isn’t the kind of media expected.')

  const length = Number(source.headers.get('content-length'))
  let body: BodyInit
  let size: number
  if (Number.isFinite(length) && length > 0) {
    size = length
    body = source.body
  } else {
    // size unknown: it has to be counted before Zernio will take it
    const chunks: Uint8Array[] = []
    let total = 0
    const reader = source.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_UNSIZED_BYTES) {
        await reader.cancel()
        throw new UserError('That file is too large to post from here. Download it and upload it in Compose instead.')
      }
      chunks.push(value)
    }
    size = total
    body = new Blob(chunks as BlobPart[])
  }

  const { uploadUrl, publicUrl } = await presignUpload(email, { contentType, size })
  await putFile(uploadUrl, contentType, size, body)
  return { publicUrl, type: kind, contentType, bytes: size }
}

/** A file the browser sent to Rello (the fallback path): `body` is the request body, `size` its declared length. */
export async function uploadStreamToZernio(
  email: string,
  file: { contentType: MediaType; size: number; filename?: string; body: ReadableStream<Uint8Array> },
): Promise<UploadedMedia> {
  const { uploadUrl, publicUrl } = await presignUpload(email, file)
  await putFile(uploadUrl, file.contentType, file.size, file.body as unknown as BodyInit)
  return { publicUrl, type: kindOfType(file.contentType), contentType: file.contentType, bytes: file.size }
}
