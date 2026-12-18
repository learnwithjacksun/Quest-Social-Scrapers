import 'server-only'
import axios, { isAxiosError } from 'axios'
import { createHash, randomBytes } from 'node:crypto'
import { ZernioApiError } from '@zernio/node'
import { z } from 'zod'
import { appUrl, zernioEnv } from '@/lib/env'
import { ConfigError } from '@/lib/errors'
import { zernioClient } from '@/lib/zernio/client'
import { ZERNIO, ZERNIO_CALLBACK_PATH, ZERNIO_SCOPES } from '@/lib/zernio/constants'

/**
 * The HTTP side of linking a Zernio account (OAuth authorization code + PKCE). No database here: lib/zernio/link.ts
 * stores the results.
 *
 * axios errors carry the whole request, which here holds the client secret, authorization codes and tokens.
 * So nothing in this file lets one escape: failures are rethrown as ZernioHttpError, which has the status and
 * Zernio's error code and nothing else, and is safe to log.
 */

/** A failed call to Zernio, stripped of everything secret. `code` is Zernio's OAuth error code (e.g. "invalid_grant"). */
export class ZernioHttpError extends Error {
  readonly name = 'ZernioHttpError'
  constructor(
    readonly status: number | undefined,
    readonly code: string | undefined,
  ) {
    super(`Zernio answered ${status ?? 'nothing'}${code ? ` (${code})` : ''}`)
  }
}

/** Zernio refused a code or refresh token: used up, expired or revoked. Retrying the same one can't work. */
export class ZernioGrantError extends ZernioHttpError {}

const http = axios.create({ timeout: 15_000 })

function sanitize(error: unknown): never {
  if (!isAxiosError(error)) throw error
  const code = typeof error.response?.data?.error === 'string' ? error.response.data.error : undefined
  const status = error.response?.status
  throw code === 'invalid_grant' ? new ZernioGrantError(status, code) : new ZernioHttpError(status, code)
}

/** Where Zernio sends people back to. In development it falls back to localhost:3000; elsewhere APP_URL is required. */
export function redirectUri(): string {
  const base = appUrl() ?? (process.env.NODE_ENV === 'production' ? undefined : 'http://localhost:3000')
  if (!base) throw new ConfigError('The app address isn’t set: set APP_URL in .env (it is part of the Zernio callback address).')
  return base + ZERNIO_CALLBACK_PATH
}

// ---- PKCE and state (RFC 7636): the verifier never leaves our server except to Zernio's token endpoint ----

export const newVerifier = () => randomBytes(32).toString('base64url')
export const challengeFor = (verifier: string) => createHash('sha256').update(verifier).digest('base64url')
export const newState = () => randomBytes(24).toString('base64url')

/** The Zernio page the person is sent to, to approve Rello. */
export function authorizeUrl(state: string, challenge: string): string {
  const { ZERNIO_CLIENT_ID } = zernioEnv()
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: ZERNIO_CLIENT_ID,
    redirect_uri: redirectUri(),
    scope: ZERNIO_SCOPES.join(' '),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })
  // spaces as %20, not "+": that is how Zernio's docs write the scope list
  return `${ZERNIO.authorize}?${query.toString().replaceAll('+', '%20')}`
}

// ---- tokens ----

const tokensSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
  /** What the person actually granted: they can turn areas down, so it can be less than asked for. */
  scope: z.string().default(''),
})
export type ZernioTokens = z.infer<typeof tokensSchema>

async function tokenRequest(form: Record<string, string>): Promise<ZernioTokens> {
  const { ZERNIO_CLIENT_ID, ZERNIO_CLIENT_SECRET } = zernioEnv()
  try {
    const res = await http.post(
      ZERNIO.token,
      new URLSearchParams({ ...form, client_id: ZERNIO_CLIENT_ID, client_secret: ZERNIO_CLIENT_SECRET }),
    )
    return tokensSchema.parse(res.data)
  } catch (error) {
    if (error instanceof z.ZodError) throw new ZernioHttpError(undefined, 'unexpected_token_response')
    return sanitize(error)
  }
}

/** Trades the one-time code from the callback for tokens. */
export const exchangeCode = (code: string, verifier: string) =>
  tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: verifier })

/** Zernio rotates the refresh token on every use: the answer's new one replaces the old. */
export const refreshTokens = (refreshToken: string) =>
  tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken })

/** Ends the whole authorization at Zernio. Best effort: it says whether it worked, and never throws. */
export async function revokeToken(refreshToken: string): Promise<boolean> {
  try {
    const { ZERNIO_CLIENT_ID, ZERNIO_CLIENT_SECRET } = zernioEnv()
    await http.post(
      ZERNIO.revoke,
      new URLSearchParams({ token: refreshToken, client_id: ZERNIO_CLIENT_ID, client_secret: ZERNIO_CLIENT_SECRET }),
    )
    return true
  } catch {
    return false
  }
}

// ---- who the tokens belong to (through Zernio's SDK, which signs these calls with the token) ----

/** Which Zernio user and workspace a token acts for: what a link is stored against. Name and email are for display. */
export async function fetchIdentity(
  accessToken: string,
): Promise<{ userId: string; workspaceId: string; name?: string; email?: string }> {
  const zernio = zernioClient(accessToken)
  try {
    const { data } = await zernio.apiKeys.verifyCredential()
    if (!data?.userId || !data.workspaceId) throw new ZernioHttpError(undefined, 'unexpected_verify_response')
    let email = data.email ?? undefined
    let name = data.name ?? undefined
    if (!email) {
      // the email only comes with the `email` scope, and not always on this call: userinfo is the sure place
      const info = await zernio.oauthserver.getOAuthUserInfo().catch(() => undefined)
      email = info?.data?.email
      name ??= info?.data?.name
    }
    return { userId: data.userId, workspaceId: data.workspaceId, name, email }
  } catch (error) {
    if (error instanceof ZernioHttpError) throw error
    if (error instanceof ZernioApiError) throw new ZernioHttpError(error.statusCode, error.code)
    throw error
  }
}
