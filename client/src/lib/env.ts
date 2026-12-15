import { z } from 'zod'

const envSchema = z.object({
  /** Base URL of the API gateway. */
  VITE_API_URL: z.url(),
})

const result = envSchema.safeParse(import.meta.env)

/** Set when the build has no valid VITE_API_URL; main.tsx then shows a clear message instead of a blank page. */
export const envError = result.success
  ? null
  : 'VITE_API_URL is missing or not a full URL (for example https://your-api.onrender.com). Set it in the host\u2019s environment variables and redeploy: it is read when the app is built.'

export const env = { API_URL: result.success ? result.data.VITE_API_URL.replace(/\/+$/, '') : '' }
