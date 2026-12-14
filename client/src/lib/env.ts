import { z } from 'zod'

const envSchema = z.object({
  /** Base URL of the API gateway. */
  VITE_API_URL: z.url(),
})

const parsed = envSchema.parse(import.meta.env)

export const env = { ...parsed, API_URL: parsed.VITE_API_URL.replace(/\/+$/, '') }
