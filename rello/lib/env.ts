import 'server-only'
import { z } from 'zod'
import { ConfigError } from '@/lib/errors'

/**
 * Server settings, read from .env. None of these are NEXT_PUBLIC_*, so none reach the browser.
 *
 * Each group is read the first time it is used, not when the module loads: an unset value
 * then breaks only the feature that needs it, and `next build` works while .env is still empty.
 */

/** An unset value and an empty one (`KEY=`) are the same thing. */
const read = (name: string) => process.env[name]?.trim() || undefined

function parse<S extends z.ZodType>(group: string, schema: S, values: Record<string, string | undefined>): z.output<S> {
  const result = schema.safeParse(values)
  if (result.success) return result.data
  const keys = [...new Set(result.error.issues.map((i) => String(i.path[0])))].join(', ')
  throw new ConfigError(`${group} isn't set up: set ${keys} in .env (see .env.example).`)
}

const trimSlashes = (url: string) => url.replace(/\/+$/, '')

/** MongoDB: users, sign-in codes and sessions. */
export function mongoEnv() {
  return parse(
    'The database',
    z.object({ MONGODB_URI: z.string().min(1), MONGODB_DB: z.string().min(1) }),
    { MONGODB_URI: read('MONGODB_URI'), MONGODB_DB: read('MONGODB_DB') ?? 'rello' },
  )
}

/** Brevo sends the sign-in codes. Outside production a missing API key is fine: the code is printed in the terminal. */
export function brevoEnv() {
  return parse(
    'Email sending',
    z.object({
      BREVO_API_KEY: z.string().min(1).optional(),
      BREVO_SENDER_EMAIL: z.email().optional(),
      BREVO_SENDER_NAME: z.string().min(1),
    }),
    {
      BREVO_API_KEY: read('BREVO_API_KEY'),
      BREVO_SENDER_EMAIL: read('BREVO_SENDER_EMAIL'),
      BREVO_SENDER_NAME: read('BREVO_SENDER_NAME') ?? 'Rello',
    },
  )
}

/** Where Rello is served. Used for the logo in emails, which needs a public address. */
export function appUrl(): string | undefined {
  const value = read('APP_URL')
  if (!value) return undefined
  return parse('The app address', z.object({ APP_URL: z.url() }), { APP_URL: value }).APP_URL.replace(/\/+$/, '')
}

/**
 * Zernio: the OAuth client Rello registered (bun run zernio:register), and the key that encrypts the
 * Zernio tokens kept in the database. Only needed once someone links their Zernio account.
 */
export function zernioEnv() {
  const env = parse(
    'Zernio linking',
    z.object({
      ZERNIO_CLIENT_ID: z.string().min(1),
      ZERNIO_CLIENT_SECRET: z.string().min(1),
      // 32 random bytes, base64: `bun -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
      TOKEN_ENCRYPTION_KEY: z.string().refine((k) => Buffer.from(k, 'base64').length === 32, 'must be 32 bytes, base64'),
    }),
    {
      ZERNIO_CLIENT_ID: read('ZERNIO_CLIENT_ID'),
      ZERNIO_CLIENT_SECRET: read('ZERNIO_CLIENT_SECRET'),
      TOKEN_ENCRYPTION_KEY: read('TOKEN_ENCRYPTION_KEY'),
    },
  )
  return { ...env, encryptionKey: Buffer.from(env.TOKEN_ENCRYPTION_KEY, 'base64') }
}

/** The scraper API Rello calls with its own API key. */
export function scraperEnv() {
  const env = parse(
    'The scraper API',
    z.object({ SCRAPER_API_URL: z.url(), SCRAPER_API_KEY: z.string().min(1) }),
    { SCRAPER_API_URL: read('SCRAPER_API_URL'), SCRAPER_API_KEY: read('SCRAPER_API_KEY') },
  )
  return { ...env, SCRAPER_API_URL: trimSlashes(env.SCRAPER_API_URL) }
}
