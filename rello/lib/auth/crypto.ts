import 'server-only'
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { CODE_LENGTH } from '@/lib/auth/constants'

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

/** CODE_LENGTH digits, leading zeros kept. */
export const newCode = () => String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0')

/** Codes are hashed together with their email, so one table of hashes can't be reused across emails. */
export const codeHash = (email: string, code: string) => sha256(`${email}:${code}`)

/** The cookie value: 32 random bytes. Only its hash is stored. */
export const newSessionToken = () => randomBytes(32).toString('base64url')

/** Constant-time comparison of two hex hashes. */
export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex')
  const y = Buffer.from(b, 'hex')
  return x.length === y.length && timingSafeEqual(x, y)
}
