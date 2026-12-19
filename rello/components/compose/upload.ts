import { MAX_PROXY_BYTES, mediaProblem } from '@/lib/publish/media-types'

/**
 * Sends one file from the browser to Zernio's storage and says where it ended up.
 *
 *   1. ask Rello for a presigned address (the file itself never touches Rello on this path),
 *   2. PUT the file straight to it, reporting progress,
 *   3. if the browser can't (storage that doesn't allow it, a network that blocks it), and the file is small enough,
 *      send it through Rello instead.
 */

export type Uploaded = { url: string; type: 'image' | 'video' }

type Reply = { ok: true; [key: string]: unknown } | { ok: false; error: string }

function send(method: 'PUT' | 'POST', url: string, file: File, onProgress: (fraction: number) => void, withCookies: boolean): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(method, url)
    xhr.setRequestHeader('Content-Type', file.type)
    // Rello's own address carries the session; Zernio's storage must not
    xhr.withCredentials = withCookies
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText })
    xhr.onerror = () => reject(new Error('network'))
    xhr.onabort = () => reject(new Error('aborted'))
    xhr.send(file)
  })
}

async function json(res: Response): Promise<Reply> {
  const data = (await res.json().catch(() => null)) as Reply | null
  return data ?? { ok: false, error: 'That didn’t work. Try again in a minute.' }
}

export async function uploadFile(file: File, onProgress: (fraction: number) => void): Promise<Uploaded> {
  const problem = mediaProblem(file)
  if (problem) throw new Error(problem)

  const asked = await json(
    await fetch('/api/publish/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentType: file.type, size: file.size }),
    }),
  )
  if (!asked.ok) throw new Error(asked.error)

  try {
    const put = await send('PUT', String(asked.uploadUrl), file, onProgress, false)
    if (put.status >= 200 && put.status < 300) return { url: String(asked.publicUrl), type: asked.type === 'image' ? 'image' : 'video' }
  } catch {
    // fall through to the way through Rello
  }

  if (file.size > MAX_PROXY_BYTES) throw new Error('Your browser couldn’t send this file to Zernio. Try again, or use a smaller file.')
  onProgress(0)
  const via = await send('POST', '/api/publish/upload', file, onProgress, true)
  let reply: Reply
  try {
    reply = JSON.parse(via.body) as Reply
  } catch {
    reply = { ok: false, error: 'That didn’t work. Try again in a minute.' }
  }
  if (!reply.ok) throw new Error(reply.error)
  return { url: String(reply.publicUrl), type: reply.type === 'image' ? 'image' : 'video' }
}
