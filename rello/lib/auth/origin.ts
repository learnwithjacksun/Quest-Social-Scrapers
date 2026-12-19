/**
 * Server Actions check that a request comes from Rello's own pages (the Origin header must match the Host).
 * Route Handlers get no such check from Next.js, so the ones that change something call this first.
 * (The session cookie is SameSite=lax, which already keeps browsers from sending it on cross-site POSTs:
 * this is the second lock on the same door.)
 */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin')
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  if (!origin || !host) return false
  try {
    return new URL(origin).host === host.split(',')[0]!.trim()
  } catch {
    return false
  }
}
