import 'server-only'
import { cache } from 'react'
import { sha256 } from '@/lib/auth/crypto'
import { collections, type ZernioLinkDoc } from '@/lib/db'
import { zernioEnv } from '@/lib/env'
import { UserError } from '@/lib/errors'
import { open, seal } from '@/lib/secret-box'
import { type ZernioLinkError } from '@/lib/zernio/constants'
import {
  authorizeUrl,
  challengeFor,
  exchangeCode,
  fetchIdentity,
  newState,
  newVerifier,
  refreshTokens,
  revokeToken,
  ZernioGrantError,
  type ZernioTokens,
} from '@/lib/zernio/oauth'

/**
 * A person's linked Zernio account: starting the link, finishing it, reading it, undoing it, and handing out
 * a working access token. The HTTP calls are in oauth.ts.
 */

const ATTEMPT_TTL_MS = 10 * 60_000
/** Refresh a little early, so a token never expires between "checked" and "used". */
const EXPIRY_MARGIN_MS = 60_000

/** A link attempt that failed, with a short reason the callback turns into a message on /connect. */
export class LinkFailure extends Error {
  readonly name = 'LinkFailure'
  constructor(readonly reason: ZernioLinkError) {
    super(`Zernio link failed: ${reason}`)
  }
}

/**
 * Step 1: remembers a link attempt (a random `state` plus the PKCE verifier, tied to this person) and returns
 * the Zernio page to send them to. One attempt at a time: starting again cancels the one before.
 */
export async function beginLink(email: string): Promise<string> {
  zernioEnv() // fail on a missing setting now, not after an attempt is saved
  const { zernioAuth } = await collections()
  const state = newState()
  const verifier = newVerifier()
  const now = Date.now()

  await zernioAuth.deleteMany({ email })
  await zernioAuth.insertOne({
    state_hash: sha256(state),
    email,
    code_verifier: verifier,
    created_at: new Date(now),
    expires_at: new Date(now + ATTEMPT_TTL_MS),
  })
  return authorizeUrl(state, challengeFor(verifier))
}

/**
 * Step 2, when Zernio sends the person back with a `code`: checks the attempt, trades the code for tokens,
 * and stores the link (sealed). Throws LinkFailure. Anything else thrown is a bug or an outage, and carries nothing secret.
 *
 * The attempt is looked up by `state` AND by who is signed in, and removed as it is read: a state can't be
 * replayed, and can't be used by another person's session (the "log in as the attacker's Zernio" trick).
 */
export async function completeLink(email: string, params: { code: string; state: string }): Promise<void> {
  const { zernioAuth, zernioLinks } = await collections()
  const attempt = await zernioAuth.findOneAndDelete({
    state_hash: sha256(params.state),
    email,
    expires_at: { $gt: new Date() },
  })
  if (!attempt) throw new LinkFailure('expired')

  let tokens: ZernioTokens
  let identity: Awaited<ReturnType<typeof fetchIdentity>>
  try {
    tokens = await exchangeCode(params.code, attempt.code_verifier)
    identity = await fetchIdentity(tokens.access_token)
  } catch (error) {
    // the details go to the log (they hold no secrets: see ZernioHttpError); the person sees a short reason
    console.error('[rello] linking Zernio failed:', error instanceof Error ? error.message : error)
    if (error instanceof ZernioGrantError) throw new LinkFailure('expired')
    throw new LinkFailure('failed')
  }

  const { encryptionKey } = zernioEnv()
  const now = new Date()
  const previous = await zernioLinks.findOneAndUpdate(
    { email },
    {
      $set: {
        zernio_user_id: identity.userId,
        workspace_id: identity.workspaceId,
        zernio_email: identity.email,
        zernio_name: identity.name,
        scope: tokens.scope,
        access_token: seal(tokens.access_token, encryptionKey),
        access_expires_at: new Date(now.getTime() + tokens.expires_in * 1000),
        refresh_token: seal(tokens.refresh_token, encryptionKey),
        updated_at: now,
      },
      $setOnInsert: { linked_at: now },
    },
    { upsert: true, returnDocument: 'before' },
  )

  // linking again replaced an older link: end its authorization at Zernio rather than leave it dangling
  if (previous) await revokeSealed(previous.refresh_token)
}

/** The person refused (or Zernio reported an error): drop the attempt so it can't linger until it expires. */
export async function cancelAttempt(email: string, state: string): Promise<void> {
  const { zernioAuth } = await collections()
  await zernioAuth.deleteOne({ state_hash: sha256(state), email })
}

/** What the pages show about a link. No tokens: those never leave this file. */
export type ZernioLinkStatus = {
  zernioEmail?: string
  zernioName?: string
  /** False when the person turned "Create posts" off on Zernio's consent screen. */
  canPublish: boolean
  /** What they actually granted, e.g. ["posts:read", "analytics:read"] */
  scopes: string[]
  linkedAt: Date
}

/** The signed-in person's link, or null. Once per request however often it is asked. */
export const getLinkStatus = cache(async (email: string): Promise<ZernioLinkStatus | null> => {
  const { zernioLinks } = await collections()
  const link = await zernioLinks.findOne(
    { email },
    { projection: { zernio_email: 1, zernio_name: 1, scope: 1, linked_at: 1 } },
  )
  if (!link) return null
  const scopes = link.scope.split(' ')
  return {
    // stored as null when Zernio didn't say
    zernioEmail: link.zernio_email ?? undefined,
    zernioName: link.zernio_name ?? undefined,
    canPublish: scopes.includes('posts:write'),
    scopes,
    linkedAt: link.linked_at,
  }
})

/** Undoes the link: forgets it here and ends the authorization at Zernio. */
export async function unlink(email: string): Promise<void> {
  const { zernioLinks } = await collections()
  const link = await zernioLinks.findOneAndDelete({ email })
  if (link) await revokeSealed(link.refresh_token)
}

/** Best effort, and never throws: a link that can't be revoked is still gone from here. */
async function revokeSealed(sealedRefreshToken: string): Promise<void> {
  try {
    await revokeToken(open(sealedRefreshToken, zernioEnv().encryptionKey))
  } catch {
    // unreadable (the key changed) or Zernio is down: the person can remove Rello under Zernio's Settings > Connected apps
  }
}

const NOT_LINKED = 'Link your Zernio account first.'
const EXPIRED = 'Your Zernio link has expired. Link it again.'

// one refresh at a time per person: Zernio rotates the refresh token, so two at once would fight over it
const refreshing = new Map<string, Promise<string>>()

/**
 * A working Zernio access token for this person (it lasts an hour; this refreshes it when it is about to end).
 * Throws a UserError if they never linked, or if Zernio has since revoked the link: then it is cleared, and
 * they link again. Use it with zernioClient() from lib/zernio/client.ts.
 */
export function getAccessToken(email: string): Promise<string> {
  let pending = refreshing.get(email)
  if (!pending) {
    pending = readOrRefresh(email).finally(() => refreshing.delete(email))
    refreshing.set(email, pending)
  }
  return pending
}

async function readOrRefresh(email: string): Promise<string> {
  const { zernioLinks } = await collections()
  const { encryptionKey } = zernioEnv()
  const link = await zernioLinks.findOne({ email })
  if (!link) throw new UserError(NOT_LINKED)
  if (link.access_expires_at.getTime() - Date.now() > EXPIRY_MARGIN_MS) return open(link.access_token, encryptionKey)

  let tokens: ZernioTokens
  try {
    tokens = await refreshTokens(open(link.refresh_token, encryptionKey))
  } catch (error) {
    if (!(error instanceof ZernioGrantError)) throw error
    // maybe another server already refreshed this link a moment ago: if so, use its result
    const fresh = await zernioLinks.findOne({ email })
    if (fresh && fresh.refresh_token !== link.refresh_token) return open(fresh.access_token, encryptionKey)
    await zernioLinks.deleteOne({ email, refresh_token: link.refresh_token })
    throw new UserError(EXPIRED)
  }

  const next: Partial<ZernioLinkDoc> = {
    access_token: seal(tokens.access_token, encryptionKey),
    access_expires_at: new Date(Date.now() + tokens.expires_in * 1000),
    refresh_token: seal(tokens.refresh_token, encryptionKey),
    updated_at: new Date(),
  }
  // only if nobody else replaced the tokens meanwhile; the new access token is good either way
  await zernioLinks.updateOne({ email, refresh_token: link.refresh_token }, { $set: next })
  return tokens.access_token
}
