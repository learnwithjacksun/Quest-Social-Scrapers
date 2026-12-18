/**
 * Registers Rello with Zernio as an OAuth app, so people can link their Zernio account. Zernio has no form or
 * review for this: one request returns the client id and secret.
 *
 *   bun run zernio:register --write                      registers http://localhost:3000 (or APP_URL, if set)
 *   bun run zernio:register --write https://rello.example.com/api/zernio/callback
 *
 * The callback address must match what the app sends, character for character, so register the address Rello is
 * served from: APP_URL + /api/zernio/callback. Give several addresses (up to 10) to cover local and live at once.
 *
 * Without --write it prints the values. With --write it adds them to .env instead (it never overwrites a value
 * that is already there), plus a TOKEN_ENCRYPTION_KEY if there isn't one: the key that seals the Zernio tokens in the database.
 */
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, appendFileSync } from 'node:fs'
import { ZERNIO, ZERNIO_CALLBACK_PATH, ZERNIO_SCOPES } from '../lib/zernio/constants'

const args = process.argv.slice(2)
const write = args.includes('--write')
let redirectUris = args.filter((a) => !a.startsWith('--'))
if (!redirectUris.length) {
  const base = (process.env.APP_URL?.trim() || 'http://localhost:3000').replace(/\/+$/, '')
  redirectUris = [base + ZERNIO_CALLBACK_PATH]
}

const envPath = new URL('../.env', import.meta.url)
const envText = existsSync(envPath) ? readFileSync(envPath, 'utf8') : ''
const has = (key: string) => new RegExp(`^${key}=\\s*\\S`, 'm').test(envText)

if (write && (has('ZERNIO_CLIENT_ID') || has('ZERNIO_CLIENT_SECRET'))) {
  console.error('.env already has a ZERNIO_CLIENT_ID or ZERNIO_CLIENT_SECRET. Not registering again: it would orphan that client.')
  console.error('To start over, remove both lines from .env first.')
  process.exit(1)
}

console.log(`Registering Rello with Zernio\n  callback: ${redirectUris.join('\n            ')}\n  scopes:   ${ZERNIO_SCOPES.join(' ')}\n`)

const res = await fetch(ZERNIO.register, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    client_name: 'Rello',
    redirect_uris: redirectUris,
    token_endpoint_auth_method: 'client_secret_post',
    grant_types: ['authorization_code', 'refresh_token'],
    scope: ZERNIO_SCOPES.join(' '),
  }),
})
const body = (await res.json().catch(() => ({}))) as Record<string, unknown>

if (!res.ok || typeof body.client_id !== 'string' || typeof body.client_secret !== 'string') {
  console.error(`Zernio refused (${res.status}): ${JSON.stringify({ error: body.error, error_description: body.error_description })}`)
  if (body.error === 'invalid_redirect_uri') {
    console.error('Zernio takes https addresses, loopback (127.0.0.1) or app schemes. If it rejects localhost, run the app on')
    console.error('http://127.0.0.1:3000, set APP_URL to that, and register again.')
  }
  process.exit(1)
}

const registration =
  typeof body.registration_access_token === 'string' && typeof body.registration_client_uri === 'string'
    ? { token: body.registration_access_token, uri: body.registration_client_uri }
    : undefined

if (!write) {
  console.log('Add these to .env:\n')
  console.log(`ZERNIO_CLIENT_ID=${body.client_id}`)
  console.log(`ZERNIO_CLIENT_SECRET=${body.client_secret}`)
  if (!has('TOKEN_ENCRYPTION_KEY')) console.log(`TOKEN_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`)
  if (registration) console.log(`\nKeep this to delete the registration later (DELETE ${registration.uri} with "Authorization: Bearer <token>"):\n${registration.token}`)
} else {
  const lines = ['', '# Zernio OAuth client, from `bun run zernio:register`', `ZERNIO_CLIENT_ID=${body.client_id}`, `ZERNIO_CLIENT_SECRET=${body.client_secret}`]
  if (!has('TOKEN_ENCRYPTION_KEY')) {
    lines.push('# Seals the Zernio tokens in the database. Lose it and people have to link Zernio again.')
    lines.push(`TOKEN_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`)
  }
  if (registration) {
    lines.push(`# To delete this registration: DELETE ${registration.uri} with the header "Authorization: Bearer <token>"`)
    lines.push(`# ZERNIO_REGISTRATION_TOKEN=${registration.token}`)
  }
  appendFileSync(envPath, lines.join('\n') + '\n')
  console.log(`Registered. client_id ${body.client_id}. The values were added to .env (the secret is not printed).`)
  console.log('Restart `next dev` if it is running, so it picks up the new values.')
}
