/**
 * The picture and video files Rello will move into Zernio's storage, and the sizes it allows.
 * No 'server-only': the Compose form (client) checks a file with the same table before uploading it.
 */

export const MEDIA_TYPES = [
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/mpeg',
] as const
export type MediaType = (typeof MEDIA_TYPES)[number]

export const isMediaType = (type: string): type is MediaType => (MEDIA_TYPES as readonly string[]).includes(type)

export const MEDIA_EXTENSIONS: Record<MediaType, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4',
  'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-m4v': 'm4v', 'video/mpeg': 'mpg',
}

export const kindOfType = (type: MediaType): 'image' | 'video' => (type.startsWith('image/') ? 'image' : 'video')

/** What an <input type="file"> may offer. */
export const MEDIA_ACCEPT = MEDIA_TYPES.join(',')

export const MAX_IMAGE_BYTES = 50 * 1024 * 1024
export const MAX_VIDEO_BYTES = 1024 * 1024 * 1024
/** A file this small can also go through Rello itself, for a browser that can't send it straight to Zernio's storage. */
export const MAX_PROXY_BYTES = 100 * 1024 * 1024

export const maxBytesFor = (type: MediaType) => (kindOfType(type) === 'image' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES)

/** Why a file can't be used, or null when it can. */
export function mediaProblem(file: { name: string; type: string; size: number }): string | null {
  if (!isMediaType(file.type)) return `${file.name} isn’t a picture or video Rello can post (JPG, PNG, WebP, GIF, MP4, MOV, WebM).`
  if (file.size <= 0) return `${file.name} is empty.`
  if (file.size > maxBytesFor(file.type)) return `${file.name} is too large (the limit is ${kindOfType(file.type) === 'image' ? '50 MB' : '1 GB'}).`
  return null
}
