// No 'server-only' here: scripts/register-zernio.ts and the /connect page also read these.

/** Zernio's OAuth 2.1 endpoints (authorization code + PKCE). https://zernio.com/developers/oauth */
export const ZERNIO = {
  issuer: 'https://zernio.com',
  register: 'https://zernio.com/api/oauth/register',
  authorize: 'https://zernio.com/oauth/authorize',
  token: 'https://zernio.com/api/oauth/token',
  revoke: 'https://zernio.com/api/oauth/revoke',
  userinfo: 'https://zernio.com/api/oauth/userinfo',
  api: 'https://zernio.com/api/v1',
} as const

/** Where Zernio sends the person back after they approve (or refuse). Must be registered, character for character. */
export const ZERNIO_CALLBACK_PATH = '/api/zernio/callback'

/**
 * What Rello asks to do in the person's Zernio workspace: publishing and scheduling, connecting accounts, reporting,
 * the inbox (comments and DMs) and comment/DM automations.
 * The registered client can only ever ask for scopes it was registered with, so register-zernio.ts uses this list too.
 * Zernio can't widen a grant later, so adding a scope means registering again (a new client id) and relinking:
 * decide the list before `bun run zernio:register --write`.
 */
export const ZERNIO_SCOPES = [
  'posts:read',
  'posts:write',
  'accounts:read',
  'accounts:write',
  'analytics:read',
  'messaging:read',
  'messaging:write',
  'automations:read',
  'automations:write',
  'email',
] as const

/** What each scope means, in words for the person approving it (shown on /connect). */
export const ZERNIO_SCOPE_LABELS = [
  'Create, schedule and manage your posts',
  'See your connected social accounts, and connect or disconnect them',
  'Read your post and account analytics',
  'Read and reply to your comments and messages',
  'Set up comment and message automations',
  'Know your Zernio email address',
] as const

/** Why a link attempt failed, as a short code that is safe to put in a URL and map to a message. */
export type ZernioLinkError = 'denied' | 'expired' | 'failed' | 'config'

export const ZERNIO_LINK_ERRORS: Record<ZernioLinkError, string> = {
  denied: 'You didn’t approve the link in Zernio. You can try again whenever you like.',
  expired: 'That link attempt expired or didn’t start from here. Start again.',
  failed: 'Zernio couldn’t be linked. Try again in a minute.',
  config: 'Linking Zernio isn’t set up on this server yet.',
}

export const isZernioLinkError = (value: unknown): value is ZernioLinkError =>
  typeof value === 'string' && Object.hasOwn(ZERNIO_LINK_ERRORS, value)
