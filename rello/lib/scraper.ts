import 'server-only'
import axios, { type AxiosInstance } from 'axios'
import { scraperEnv } from '@/lib/env'

let instance: AxiosInstance | undefined

/**
 * Rello's client for the scraper API, signed with Rello's own API key.
 * Server-only: the key must never reach the browser, so call this from
 * Server Components, Server Actions and Route Handlers, and give the browser Rello's own routes.
 */
export function getScraper(): AxiosInstance {
  if (!instance) {
    const env = scraperEnv()
    instance = axios.create({
      baseURL: env.SCRAPER_API_URL,
      headers: { 'Content-Type': 'application/json', 'X-API-Key': env.SCRAPER_API_KEY },
      // the API answers 504 after 90 s (UPSTREAM_TIMEOUT_MS), so wait a little longer than that
      timeout: 95_000,
    })
  }
  return instance
}
