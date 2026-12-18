import 'server-only'
import Zernio from '@zernio/node'

/**
 * Zernio's official SDK, acting as one linked person: their OAuth access token goes out as the Bearer
 * credential, so every call is limited to what they approved (and to the workspace they picked).
 * Get the token from getAccessToken() in lib/zernio/link.ts, which refreshes it when it has expired.
 *
 *   const zernio = zernioClient(await getAccessToken(email))
 *   await zernio.accounts.listAccounts()
 *
 * One client per call is the intended use: it holds the token, so never share one between people.
 * Server-only: a token must never reach the browser.
 */
export const zernioClient = (accessToken: string) => new Zernio({ apiKey: accessToken, timeout: 30_000 })
