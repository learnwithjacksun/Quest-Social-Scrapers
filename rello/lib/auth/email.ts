import 'server-only'
import axios from 'axios'
import { appUrl, brevoEnv } from '@/lib/env'
import { ConfigError, UserError } from '@/lib/errors'

/** `terminal` means the code was printed in the server's terminal (development without Brevo). */
export type Delivery = 'email' | 'terminal'

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email'

/** The logo in the email needs an address mail apps can reach, so not a local one. */
function logoUrl(): string | undefined {
  const base = appUrl()
  if (!base) return undefined
  const host = new URL(base).hostname
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return undefined
  return `${base}/email-logo.png`
}

const text = (code: string, ttlMin: number) =>
  [
    `Your Rello code: ${code}`,
    '',
    `Enter it on the sign-in page. It works for ${ttlMin} minutes.`,
    '',
    "If you didn't ask for it, ignore this email: nothing happens without the code.",
  ].join('\n')

function html(code: string, ttlMin: number) {
  const logo = logoUrl()
  return `<!doctype html>
<html><body style="margin:0;padding:24px;background:#ffffff;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0d0d0d">
  ${logo ? `<img src="${logo}" alt="Rello" width="48" style="display:block;margin:0 0 24px;height:auto;border:0" />` : ''}
  <p style="margin:0 0 12px;font-size:16px">Your sign-in code:</p>
  <p style="margin:0 0 16px;font-size:32px;font-weight:700;letter-spacing:8px;color:#4169e1">${code}</p>
  <p style="margin:0 0 8px;font-size:15px">Enter it on the sign-in page. It works for ${ttlMin} minutes.</p>
  <p style="margin:0;font-size:13px;color:#5d5d5d">If you didn't ask for it, ignore this email: nothing happens without the code.</p>
</body></html>`
}

/**
 * Sends the sign-in code through Brevo's transactional email API.
 * Outside production, without a BREVO_API_KEY, the code is printed in the terminal instead.
 */
export async function sendSignInCode(to: string, code: string, ttlMin: number): Promise<Delivery> {
  const brevo = brevoEnv()

  if (!brevo.BREVO_API_KEY) {
    if (process.env.NODE_ENV === 'production') {
      throw new ConfigError("Email sending isn't set up: set BREVO_API_KEY in .env.")
    }
    console.log(`\n[rello] Sign-in code for ${to}: ${code}\n[rello] BREVO_API_KEY is empty, so nothing was emailed.\n`)
    return 'terminal'
  }
  if (!brevo.BREVO_SENDER_EMAIL) {
    throw new ConfigError("Email sending isn't set up: set BREVO_SENDER_EMAIL in .env (a sender verified in Brevo).")
  }

  try {
    await axios.post(
      BREVO_URL,
      {
        sender: { email: brevo.BREVO_SENDER_EMAIL, name: brevo.BREVO_SENDER_NAME },
        to: [{ email: to }],
        subject: `${code} is your Rello sign-in code`,
        textContent: text(code, ttlMin),
        htmlContent: html(code, ttlMin),
      },
      { headers: { 'api-key': brevo.BREVO_API_KEY, accept: 'application/json' }, timeout: 15_000 },
    )
  } catch (error) {
    // the reason is for whoever runs the server, not for the person signing up
    if (axios.isAxiosError(error)) {
      console.error(`[rello] Brevo refused the email: ${error.response?.status ?? error.code}`, error.response?.data)
    } else {
      console.error('[rello] Brevo request failed', error)
    }
    throw new UserError("We couldn't send the email. Try again in a minute.")
  }
  return 'email'
}
