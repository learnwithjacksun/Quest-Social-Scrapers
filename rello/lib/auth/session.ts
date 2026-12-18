import 'server-only'
import { cookies } from 'next/headers'
import { cache } from 'react'
import { SESSION_COOKIE } from '@/lib/auth/constants'
import { newSessionToken, sha256 } from '@/lib/auth/crypto'
import { collections } from '@/lib/db'

const SESSION_TTL_MS = 30 * 24 * 3600 * 1000

/**
 * Signs `email` in: stores a session and sets its cookie.
 * The cookie holds a random token and the database only its hash, so a leaked database can't sign anyone in.
 */
export async function createSession(email: string) {
  const token = newSessionToken()
  const now = new Date()
  const expires = new Date(now.getTime() + SESSION_TTL_MS)

  const { sessions } = await collections()
  await sessions.insertOne({ token_hash: sha256(token), email, created_at: now, expires_at: expires })

  ;(await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires,
  })
}

/**
 * Who is signed in, or null. This is the real check: proxy.ts only looks for the cookie.
 * Reads cookies, so with Cache Components call it inside a <Suspense> boundary.
 */
export const getSession = cache(async (): Promise<{ email: string } | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  if (!token) return null

  const { sessions } = await collections()
  const doc = await sessions.findOne({ token_hash: sha256(token), expires_at: { $gt: new Date() } })
  return doc ? { email: doc.email } : null
})

export async function destroySession() {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (token) {
    const { sessions } = await collections()
    await sessions.deleteOne({ token_hash: sha256(token) })
  }
  store.delete(SESSION_COOKIE)
}
