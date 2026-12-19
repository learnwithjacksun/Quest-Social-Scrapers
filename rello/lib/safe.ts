/**
 * Everything Rello shows from the scrapers (and from Zernio) is somebody else's data: links, image addresses and text.
 * Text is always rendered as text (React escapes it). Links and images get checked here before they reach an
 * href/src, so a `javascript:` or `data:` address from a profile can never run.
 */

/** The address if it is a plain http(s) link, else undefined. Use for every href that comes from outside. */
export function safeHref(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (!text || text.length > 2048) return undefined
  try {
    const url = new URL(text)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined
  } catch {
    return undefined
  }
}

/** Same rule for an image address. */
export const safeImg = safeHref

/** "@name", "#tag" or a link end up in URLs as one path or query value: this keeps only what a handle can hold. */
export function cleanHandle(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/^[@#]+/, '').replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 64) : ''
}

/** A search/keyword string from the address bar: trimmed, no control characters, bounded. */
export function cleanQuery(value: unknown, max = 200): string {
  if (typeof value !== 'string') return ''
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

/** "1234567" -> "1.2M". Null/undefined -> undefined, so callers can skip the field. */
export function compact(value: number | null | undefined): string | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

/** 3725 -> "1:02:05", 75 -> "1:15" */
export function clock(seconds: number | null | undefined): string | undefined {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return undefined
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

/** 1536000 -> "1.5 MB" */
export function bytes(value: number | null | undefined): string | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined
  const units = ['B', 'KB', 'MB', 'GB']
  let n = value
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${n >= 10 || i === 0 ? Math.round(n) : n.toFixed(1)} ${units[i]}`
}
