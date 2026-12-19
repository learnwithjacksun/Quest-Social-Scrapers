import 'server-only'
import type { Zernio } from '@/lib/zernio/api'

/** Zernio's posts, reduced to what Rello's Posts, Calendar and detail pages show. Anything missing or odd is dropped, never thrown on. */

export const STATUS_TABS = [
  { id: 'all', label: 'All', status: undefined },
  { id: 'scheduled', label: 'Scheduled', status: 'scheduled' },
  { id: 'published', label: 'Published', status: 'published' },
  { id: 'draft', label: 'Drafts', status: 'draft' },
  { id: 'failed', label: 'Failed', status: 'failed' },
] as const
export type StatusTab = (typeof STATUS_TABS)[number]['id']

export type PostStatus = 'draft' | 'pending_approval' | 'scheduled' | 'publishing' | 'published' | 'partial' | 'failed' | 'cancelled'
const STATUSES: readonly string[] = ['draft', 'pending_approval', 'scheduled', 'publishing', 'published', 'partial', 'failed', 'cancelled']

export type PostTarget = {
  platform: string
  accountId: string | null
  accountName: string | null
  status: string | null
  url: string | null
  publishedAt: string | null
  error: string | null
}

export type PostRow = {
  id: string
  text: string
  status: PostStatus
  /** the time it is (or was) set to go out */
  when: string | null
  createdAt: string | null
  media: { type: 'image' | 'video'; url: string }[]
  targets: PostTarget[]
}

type RawTarget = {
  platform?: string
  accountId?: string | { _id?: string; username?: string; displayName?: string }
  status?: string
  platformPostUrl?: string | null
  publishedAt?: string
  scheduledFor?: string
  errorMessage?: string
}
type RawPost = {
  _id?: string
  title?: string | null
  content?: string | null
  status?: string
  scheduledFor?: string
  createdAt?: string
  mediaItems?: { type?: string; url?: string }[]
  platforms?: RawTarget[]
}

export function toPostRow(raw: RawPost): PostRow | null {
  if (!raw._id || !raw.status || !STATUSES.includes(raw.status)) return null
  const targets = (raw.platforms ?? []).flatMap((t): PostTarget[] => {
    if (!t.platform) return []
    const account = typeof t.accountId === 'object' ? t.accountId : null
    return [
      {
        platform: t.platform,
        accountId: typeof t.accountId === 'string' ? t.accountId : (account?._id ?? null),
        accountName: account?.displayName || account?.username || null,
        status: t.status ?? null,
        url: t.platformPostUrl?.startsWith('https://') ? t.platformPostUrl : null,
        publishedAt: t.publishedAt ?? null,
        error: t.errorMessage ? t.errorMessage.slice(0, 300) : null,
      },
    ]
  })
  const published = targets.find((t) => t.publishedAt)?.publishedAt ?? null
  const when = raw.status === 'published' || raw.status === 'partial' ? (published ?? raw.scheduledFor ?? null) : (raw.scheduledFor ?? null)
  return {
    id: raw._id,
    text: (raw.content ?? raw.title ?? '').trim(),
    status: raw.status as PostStatus,
    when,
    createdAt: raw.createdAt ?? null,
    media: (raw.mediaItems ?? []).flatMap((m) => (m.url?.startsWith('https://') && (m.type === 'image' || m.type === 'video') ? [{ type: m.type, url: m.url }] : [])),
    targets,
  }
}

export const PAGE_SIZE = 20

export type PostPage = { posts: PostRow[]; page: number; pages: number; total: number }

export async function listPostRows(zernio: Zernio, opts: { status?: string; platform?: string; accountId?: string; page: number; from?: string; to?: string; limit?: number; sort?: 'scheduled-asc' | 'scheduled-desc' | 'created-desc' }): Promise<PostPage> {
  const limit = opts.limit ?? PAGE_SIZE
  const res = (
    await zernio.posts.listPosts({
      query: {
        ...(opts.status ? { status: opts.status } : {}),
        ...(opts.platform ? { platform: opts.platform } : {}),
        ...(opts.accountId ? { accountId: opts.accountId } : {}),
        ...(opts.from ? { fromDate: opts.from } : {}),
        ...(opts.to ? { toDate: opts.to } : {}),
        sortBy: opts.sort ?? (opts.status === 'scheduled' ? 'scheduled-asc' : 'created-desc'),
        page: opts.page,
        limit,
      },
    })
  ).data as { posts?: RawPost[]; pagination?: { page?: number; pages?: number; total?: number } } | undefined
  const posts = (res?.posts ?? []).flatMap((p) => {
    const row = toPostRow(p)
    return row ? [row] : []
  })
  const total = typeof res?.pagination?.total === 'number' ? res.pagination.total : posts.length
  return { posts, page: res?.pagination?.page ?? opts.page, pages: Math.max(1, res?.pagination?.pages ?? Math.ceil(total / limit)), total }
}

export type PostMetrics = {
  impressions: number | null
  reach: number | null
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  saves: number | null
  clicks: number | null
}

export type PlatformMetrics = { platform: string; metrics: PostMetrics }

type RawMetrics = Record<string, unknown>
const metric = (m: RawMetrics | undefined, k: string): number | null => (typeof m?.[k] === 'number' && Number.isFinite(m[k]) ? (m[k] as number) : null)
const metricsOf = (m: RawMetrics | undefined): PostMetrics => ({
  impressions: metric(m, 'impressions'), reach: metric(m, 'reach'), views: metric(m, 'views'), likes: metric(m, 'likes'),
  comments: metric(m, 'comments'), shares: metric(m, 'shares'), saves: metric(m, 'saves'), clicks: metric(m, 'clicks'),
})

/** One post's numbers, overall and per platform. Needs Zernio's analytics add-on, so the caller treats a failure as "no numbers". */
export async function loadPostMetrics(zernio: Zernio, postId: string): Promise<{ total: PostMetrics; byPlatform: PlatformMetrics[]; message: string | null }> {
  const res = (await zernio.analytics.getAnalytics({ query: { postId } })).data as
    | { analytics?: RawMetrics; platformAnalytics?: { platform?: string; analytics?: RawMetrics }[]; message?: string | null }
    | undefined
  return {
    total: metricsOf(res?.analytics),
    byPlatform: (res?.platformAnalytics ?? []).flatMap((p) => (p.platform ? [{ platform: p.platform, metrics: metricsOf(p.analytics) }] : [])),
    message: typeof res?.message === 'string' ? res.message.slice(0, 300) : null,
  }
}

export async function loadPostRow(zernio: Zernio, postId: string): Promise<PostRow | null> {
  const res = (await zernio.posts.getPost({ path: { postId } })).data as { post?: RawPost } | undefined
  return res?.post ? toPostRow(res.post) : null
}
