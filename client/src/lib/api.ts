import axios, { type AxiosResponse } from 'axios'
import { env } from '@/lib/env'
import { getToken } from '@/lib/token'

/** The gateway's error body: { error: { code, message, platform?, details?, request_id? } } */
export type ApiErrorBody = {
  error: { code: string; message: string; platform?: string; details?: unknown; request_id?: string }
}

export const api = axios.create({
  baseURL: env.API_URL,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.set('Authorization', `Bearer ${token}`)
  return config
})

export const isSignedOut = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 401

/** Turns any failure into a sentence a person can act on. */
export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const body = error.response?.data as Partial<ApiErrorBody> | undefined
    if (body?.error?.message) return body.error.message
    if (!error.response) return 'We couldn’t reach the server. Check your connection and try again.'
    return error.message
  }
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}

/** One request, with everything the playground shows about it. Never throws on HTTP errors. */
export type Exchange<T = unknown> = {
  ok: boolean
  status: number
  ms: number
  data: T | ApiErrorBody | null
  headers: { cache?: string; requestId?: string; rateRemaining?: string; rateLimit?: string }
  networkError?: string
}

export async function exchange<T = unknown>(path: string, params: Record<string, string>, fresh?: boolean): Promise<Exchange<T>> {
  const started = performance.now()
  let res: AxiosResponse
  try {
    res = await api.get(path, {
      params,
      headers: fresh ? { 'Cache-Control': 'no-cache' } : undefined,
      validateStatus: () => true,
    })
  } catch (error) {
    return { ok: false, status: 0, ms: Math.round(performance.now() - started), data: null, headers: {}, networkError: errorMessage(error) }
  }
  const h = (name: string) => res.headers[name] as string | undefined
  return {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    ms: Math.round(performance.now() - started),
    data: res.data,
    headers: { cache: h('x-cache'), requestId: h('x-request-id'), rateRemaining: h('x-ratelimit-remaining'), rateLimit: h('x-ratelimit-limit') },
  }
}
