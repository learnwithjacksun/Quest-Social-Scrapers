import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, exchange } from '@/lib/api'
import { getToken, setToken } from '@/lib/token'

// ---- catalog ------------------------------------------------------------------------

export type ActionParam = {
  name: string
  required: boolean
  type: 'string' | 'integer' | 'number' | 'boolean'
  description?: string
  enum?: string[]
  default?: string | number | boolean
  minimum?: number
  maximum?: number
  format?: string
  example?: string
}

export type Action = {
  id: string
  platform: string
  category: string
  title: string
  description: string
  endpoint: string
  path: string
  params: ActionParam[]
  paginated: boolean
  unified: { route: string; param: string; from: string } | null
}

export type Category = { id: string; label: string; actions: Action[] }

export type PlatformCatalog = {
  id: string
  label: string
  aliases: string[]
  source: string
  action_count: number
  categories: Category[]
}

export type PlatformSummary = {
  id: string
  label: string
  aliases: string[]
  source: string
  action_count: number
  categories: { id: string; label: string; action_count: number }[]
  unified: string[]
}

export type RunEnvelope = {
  platform: string
  action: string
  endpoint: string
  params: Record<string, string>
  next_cursor?: string
  data: unknown
}

// ---- unified shapes -------------------------------------------------------------------

export type Author = {
  id: string | null
  username: string | null
  name: string | null
  avatar: string | null
  verified: boolean | null
  url: string | null
}

export type Profile = {
  platform: string
  id: string | null
  username: string | null
  name: string | null
  bio: string | null
  avatar: string | null
  banner: string | null
  website: string | null
  url: string | null
  verified: boolean | null
  private: boolean | null
  created_at: string | null
  stats: Record<'followers' | 'following' | 'posts' | 'likes' | 'views', number | null>
}

export type Media = {
  type: 'image' | 'video' | 'gif'
  url: string | null
  thumbnail: string | null
  width: number | null
  height: number | null
  duration_seconds: number | null
}

export type Post = {
  platform: string
  id: string | null
  url: string | null
  type: 'video' | 'image' | 'carousel' | 'text'
  is_short_form: boolean
  title: string | null
  text: string | null
  created_at: string | null
  created_text: string | null
  author: Author | null
  stats: Record<'views' | 'likes' | 'comments' | 'shares' | 'reposts' | 'quotes' | 'saves', number | null>
  thumbnail: string | null
  duration_seconds: number | null
  media: Media[]
  hashtags: string[]
}

export type Comment = {
  platform: string
  id: string | null
  post_id: string | null
  url: string | null
  text: string | null
  created_at: string | null
  created_text: string | null
  author: Author | null
  stats: { likes: number | null; replies: number | null }
  is_pinned: boolean | null
}

export type Page<T> = {
  platform: string
  items: T[]
  count: number
  total: number | null
  next_cursor: string | null
  has_more: boolean
}

export type Health = {
  status: 'ok' | 'degraded' | 'down'
  version: string
  cache: string
  jobs?: { store: string; running: number }
  scrapers: Record<string, { ok: boolean; ms: number; error?: string }>
}

// ---- catalog & run ------------------------------------------------------------------

export function useCatalog() {
  return useQuery({
    queryKey: ['catalog'],
    queryFn: async () => (await api.get<{ platforms: PlatformSummary[] }>('/v1/catalog')).data.platforms,
    staleTime: 10 * 60_000,
  })
}

export function usePlatform(id: string | undefined) {
  return useQuery({
    queryKey: ['catalog', id],
    queryFn: async () => (await api.get<PlatformCatalog>(`/v1/catalog/${id}`)).data,
    enabled: !!id,
    staleTime: 10 * 60_000,
  })
}

export type RunInput = { platform: string; action: string; params: Record<string, string>; fresh?: boolean }

/** Runs an action through GET /v1/run, keeping status, timing and headers for display. */
export function useRunAction() {
  return useMutation({
    mutationFn: ({ platform, action, params, fresh }: RunInput) =>
      exchange<RunEnvelope>('/v1/run', { platform, action, ...params }, fresh),
  })
}

/** Calls the unified route matching an action (Profile / Post / pages of them). */
export function useUnified() {
  return useMutation({
    mutationFn: ({ route, params }: { route: string; params: Record<string, string> }) =>
      exchange<Profile | Post | Page<Post> | Page<Comment>>(route, params),
  })
}

// ---- sign in & account --------------------------------------------------------------

export type User = { email: string; plan: string }

export function useSession() {
  return useQuery({
    queryKey: ['session'],
    queryFn: async () => {
      const data = (await api.get<{ user: User | null; sign_in: boolean }>('/v1/auth/session')).data
      if (!data.user && getToken()) setToken(null) // expired or signed out elsewhere
      return data
    },
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: true,
  })
}

export function useRequestCode() {
  return useMutation({
    mutationFn: async (email: string) =>
      (await api.post<{ email: string; expires_in: number; delivery: 'email' | 'server-log' }>('/v1/auth/request-code', { email })).data,
  })
}

export type ApiKey = { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null }
/** The full `key` comes back only when it is created or regenerated. */
export type NewApiKey = ApiKey & { key: string }

export type SignIn = { email: string; plan: string; new_account: boolean; api_key: NewApiKey | null; token: string }

export function useVerifyCode() {
  return useMutation({
    mutationFn: async (input: { email: string; code: string }) => (await api.post<SignIn>('/v1/auth/verify', input)).data,
    onSuccess: (r) => setToken(r.token),
  })
}

export function useSignOut() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => api.post('/v1/auth/logout'),
    onSettled: () => {
      setToken(null) // signed out on this device even if the server couldn't be reached
      qc.clear()
      qc.setQueryData(['session'], { user: null, sign_in: true })
    },
  })
}

export function useApiKeys() {
  return useQuery({
    queryKey: ['keys'],
    queryFn: async () => (await api.get<{ keys: ApiKey[]; max: number }>('/v1/account/keys')).data,
  })
}

function useKeyMutation<V, R>(mutationFn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn, onSettled: () => qc.invalidateQueries({ queryKey: ['keys'] }) })
}

export const useCreateKey = () => useKeyMutation(async (name: string) => (await api.post<NewApiKey>('/v1/account/keys', { name })).data)
export const useRegenerateKey = () =>
  useKeyMutation(async (id: string) => (await api.post<NewApiKey>(`/v1/account/keys/${id}/regenerate`, {})).data)
export const useRevokeKey = () => useKeyMutation(async (id: string) => void (await api.delete(`/v1/account/keys/${id}`)))

export type Usage = {
  today: { requests: number; errors: number }
  last_30_days: { requests: number; errors: number }
  downloads: { today: { files: number; bytes: number }; last_30_days: { files: number; bytes: number } }
  by_platform: Record<string, number>
  by_kind: Record<string, number>
  by_day: { day: string; requests: number; errors: number }[]
}

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => (await api.get<{ email: string; plan: string; member_since: string | null; usage: Usage }>('/v1/me')).data,
    refetchInterval: 60_000,
  })
}

// ---- downloads ----------------------------------------------------------------------

export type MediaQuality = { id: string; label: string; size_bytes: number | null; download_url: string }

export type MediaList = {
  platform: string
  post: { id: string; url: string | null; title: string | null; author: string | null; thumbnail: string | null }
  links_expire_at: string
  items: {
    index: number
    kind: 'video' | 'image' | 'audio'
    width: number | null
    height: number | null
    duration_seconds: number | null
    thumbnail: string | null
    default_quality: string
    download_url: string
    qualities: MediaQuality[]
  }[]
  audio: { default_format: string; formats: { format: string; download_url: string }[] } | null
  zip_url: string | null
}

export function useMedia(url: string | null) {
  return useQuery({
    queryKey: ['media', url],
    queryFn: async () => (await api.get<MediaList>('/v1/media', { params: { url } })).data,
    enabled: !!url,
    retry: false,
    staleTime: 20 * 60_000, // the signed links last 30 minutes
  })
}
