'use server'

import { MongoServerError } from 'mongodb'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { CODE_LENGTH } from '@/lib/auth/constants'
import { codeHash, newCode, sameHash } from '@/lib/auth/crypto'
import { type Delivery, sendSignInCode } from '@/lib/auth/email'
import { createSession, destroySession } from '@/lib/auth/session'
import { collections } from '@/lib/db'
import { ConfigError, UserError } from '@/lib/errors'

// Same rules as the scraper API's own sign-in. (A 'use server' file can only export async functions,
// so these stay private.)
const CODE_TTL_MIN = 10
const RESEND_COOLDOWN_S = 60
const CODES_PER_HOUR = 5
const MAX_ATTEMPTS = 5

const GENERIC_ERROR = 'Something went wrong on our side. Try again in a minute.'

export type RequestCodeResult = { ok: true; email: string; delivery: Delivery } | { ok: false; error: string }
export type VerifyCodeResult = { ok: false; error: string }

// a brand-new account is first offered the (optional) Zernio link; everyone else goes straight in
const AFTER_SIGN_UP = '/connect'
const AFTER_SIGN_IN = '/dashboard'

const BAD_EMAIL = 'Enter a valid email address.'
const BAD_CODE = `The code is the ${CODE_LENGTH} digits from the email.`

// the message is also set on z.string(): without it a non-string (only possible from a hand-made request)
// would show Zod's own "expected string, received undefined"
const emailSchema = z.string(BAD_EMAIL).trim().toLowerCase().pipe(z.email(BAD_EMAIL).max(254, BAD_EMAIL))
const codeSchema = z.string(BAD_CODE).trim().regex(new RegExp(`^\\d{${CODE_LENGTH}}$`), BAD_CODE)

/** Server Actions are public endpoints: what arrives is untrusted, whatever the form sends. */
function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value)
  if (!result.success) throw new UserError(result.error.issues[0]?.message ?? 'That does not look right.')
  return result.data
}

/** Turns anything thrown into a message the form can show. Details go to the server log, not the screen. */
async function guard<T extends object>(run: () => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message }
    if (error instanceof ConfigError) {
      console.error(`[rello] ${error.message}`)
      // the setting's name helps whoever runs `next dev`, and means nothing to a visitor
      return { ok: false, error: process.env.NODE_ENV === 'production' ? GENERIC_ERROR : error.message }
    }
    console.error('[rello] sign-in failed', error)
    return { ok: false, error: GENERIC_ERROR }
  }
}

/** Step 1: email a sign-in code. Answers the same whether or not the email already has an account. */
export async function requestCode(rawEmail: unknown): Promise<RequestCodeResult> {
  return guard(async () => {
    const email = parse(emailSchema, rawEmail)
    const { codes } = await collections()
    const now = Date.now()

    const last = await codes.findOne({ email }, { sort: { created_at: -1 } })
    const wait = last ? RESEND_COOLDOWN_S - Math.floor((now - last.created_at.getTime()) / 1000) : 0
    if (wait > 0) throw new UserError(`A code was just sent. Wait ${wait}s before asking for another.`)

    const recent = await codes.countDocuments({ email, created_at: { $gt: new Date(now - 3600_000) } })
    if (recent >= CODES_PER_HOUR) throw new UserError('Too many codes for this email in the last hour. Try again later.')

    const code = newCode()
    let insertedId
    try {
      ;({ insertedId } = await codes.insertOne({
        email,
        code_hash: codeHash(email, code),
        attempts: 0,
        used: false,
        slot: Math.floor(now / 60_000),
        created_at: new Date(now),
        expires_at: new Date(now + CODE_TTL_MIN * 60_000),
        purge_at: new Date(now + 3600_000),
      }))
    } catch (error) {
      // a parallel request already made this minute's code
      if (error instanceof MongoServerError && error.code === 11000) {
        throw new UserError('A code was just sent. Wait a minute before asking for another.')
      }
      throw error
    }

    try {
      const delivery = await sendSignInCode(email, code, CODE_TTL_MIN)
      return { ok: true as const, email, delivery }
    } catch (error) {
      await codes.deleteOne({ _id: insertedId }) // a code that never went out doesn't count against the limits
      throw error
    }
  })
}

/** Step 2: check the code. On success the person is signed in (a new email becomes a new account) and sent on: new accounts to /connect, the rest to the dashboard. */
export async function verifyCode(rawEmail: unknown, rawCode: unknown): Promise<VerifyCodeResult> {
  const result = await guard(async () => {
    const email = parse(emailSchema, rawEmail)
    const code = parse(codeSchema, rawCode)
    const { codes, users } = await collections()
    const now = new Date()

    // Use up an attempt BEFORE comparing, in one atomic step: guesses sent in parallel
    // can't all see "0 attempts used" and slip past the limit.
    const doc = await codes.findOneAndUpdate(
      { email, used: false, expires_at: { $gt: now }, attempts: { $lt: MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { sort: { created_at: -1 }, returnDocument: 'after' },
    )
    if (!doc) throw new UserError('No valid code for this email (expired or used up). Ask for a new one.')

    if (!sameHash(doc.code_hash, codeHash(email, code))) {
      const left = MAX_ATTEMPTS - doc.attempts
      throw new UserError(
        left > 0
          ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.`
          : 'Wrong code. That was the last try: ask for a new code.',
      )
    }

    // only one request can win with a given code
    const claimed = await codes.updateOne({ _id: doc._id, used: false }, { $set: { used: true } })
    if (claimed.modifiedCount !== 1) throw new UserError('That code was already used. Ask for a new one.')
    await codes.updateMany({ email, used: false }, { $set: { used: true } }) // older codes stop working too

    const user = await users.updateOne({ email }, { $setOnInsert: { created_at: now }, $set: { last_login_at: now } }, { upsert: true })
    await createSession(email)
    return { ok: true as const, isNew: user.upsertedCount === 1 }
  })

  if (!result.ok) return result
  redirect(result.isNew ? AFTER_SIGN_UP : AFTER_SIGN_IN) // outside guard(): redirect() works by throwing
}

export async function signOut() {
  await destroySession()
  redirect('/')
}
