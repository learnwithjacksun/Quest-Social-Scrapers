import { Link } from 'react-router-dom'
import { PlatformBadge } from '@/components/platform-badge'
import type { Author, Comment, Page, Post, Profile } from '@/lib/gateway'

const fmt = (n: number | null) => (n === null ? '—' : Intl.NumberFormat('en', { notation: 'compact' }).format(n))
const when = (iso: string | null, text: string | null) => (iso ? new Date(iso).toLocaleDateString() : (text ?? ''))

/** Renders whatever a unified route answered: a Profile, a Post, or a page of either. */
export function UnifiedView({ data }: { data: unknown }) {
  const d = data as Record<string, unknown>
  if (Array.isArray(d?.items)) {
    const page = d as unknown as Page<Post | Comment>
    return (
      <div className="space-y-3">
        <p className="text-xs text-muted">
          {page.count} items{page.total !== null ? ` of ${fmt(page.total)}` : ''}
          {page.has_more ? ' · more pages available (next_cursor)' : ''}
        </p>
        {page.items.map((item, i) =>
          'type' in item ? <PostCard key={item.id ?? i} post={item} /> : <CommentCard key={item.id ?? i} comment={item} />,
        )}
      </div>
    )
  }
  if (d && 'stats' in d && 'bio' in d) return <ProfileCard profile={d as unknown as Profile} />
  if (d && 'media' in d) return <PostCard post={d as unknown as Post} />
  return <p className="text-sm text-muted">Nothing to show.</p>
}

export function ProfileCard({ profile: p }: { profile: Profile }) {
  return (
    <div className="overflow-hidden rounded-xl bg-canvas">
      {p.banner && <img src={p.banner} alt="" className="h-24 w-full object-cover" referrerPolicy="no-referrer" />}
      <div className="flex gap-4 p-4">
        <Avatar src={p.avatar} platform={p.platform} size="h-16 w-16" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold">{p.name ?? p.username}</span>
            {p.verified && <span className="rounded bg-brand-soft px-1.5 text-xs text-brand-text">verified</span>}
            {p.private && <span className="rounded bg-subtle px-1.5 text-xs text-muted">private</span>}
          </div>
          {p.username && (
            <a href={p.url ?? '#'} target="_blank" rel="noreferrer noopener" className="text-sm text-muted hover:underline">
              @{p.username}
            </a>
          )}
          {p.bio && <p className="whitespace-pre-wrap text-sm text-ink">{p.bio}</p>}
          {p.website && (
            <a href={p.website} target="_blank" rel="noreferrer noopener" className="block truncate text-sm text-brand-text hover:underline">
              {p.website}
            </a>
          )}
          <div className="flex flex-wrap gap-4 pt-1 text-sm">
            {(['followers', 'following', 'posts', 'likes', 'views'] as const).map((k) =>
              p.stats[k] === null ? null : (
                <span key={k}>
                  <b>{fmt(p.stats[k])}</b> <span className="text-muted">{k}</span>
                </span>
              ),
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export function PostCard({ post: p }: { post: Post }) {
  const thumb = p.thumbnail ?? p.media[0]?.thumbnail ?? null
  return (
    <div className="flex gap-3 rounded-xl bg-canvas p-3">
      {thumb ? (
        <img src={thumb} alt="" className="h-16 w-16 sm:h-24 sm:w-24 shrink-0 rounded-lg object-cover" referrerPolicy="no-referrer" loading="lazy" />
      ) : (
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg bg-subtle text-xs text-muted">{p.type}</div>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <AuthorLine author={p.author} platform={p.platform} extra={when(p.created_at, p.created_text)} />
        {p.title && <p className="font-medium">{p.title}</p>}
        {p.text && <p className="line-clamp-3 whitespace-pre-wrap text-sm text-ink">{p.text}</p>}
        <div className="flex flex-wrap gap-3 text-xs text-muted">
          <span className="rounded bg-subtle px-1.5">
            {p.type}
            {p.is_short_form ? ' · short' : ''}
            {p.media.length > 1 ? ` · ${p.media.length} media` : ''}
          </span>
          {(['views', 'likes', 'comments', 'shares', 'reposts'] as const).map((k) =>
            p.stats[k] === null ? null : (
              <span key={k}>
                {fmt(p.stats[k])} {k}
              </span>
            ),
          )}
          {p.url && (
            <a href={p.url} target="_blank" rel="noreferrer noopener" className="text-brand-text hover:underline">
              open ↗
            </a>
          )}
          {p.url && p.media.length > 0 && (
            <Link to={`/download?url=${encodeURIComponent(p.url)}`} className="font-semibold text-brand-text hover:underline">
              Download media →
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}

export function CommentCard({ comment: c }: { comment: Comment }) {
  return (
    <div className="rounded-xl bg-canvas p-3">
      <AuthorLine author={c.author} platform={c.platform} extra={when(c.created_at, c.created_text)} />
      <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{c.text}</p>
      <div className="mt-1 flex gap-3 text-xs text-muted">
        {c.is_pinned && <span className="text-amber-700 dark:text-amber-300">pinned</span>}
        <span>{fmt(c.stats.likes)} likes</span>
        {c.stats.replies !== null && <span>{fmt(c.stats.replies)} replies</span>}
      </div>
    </div>
  )
}

function AuthorLine({ author, platform, extra }: { author: Author | null; platform: string; extra: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <Avatar src={author?.avatar ?? null} platform={platform} size="h-6 w-6" />
      <span className="truncate font-medium">{author?.name ?? author?.username ?? 'unknown'}</span>
      {author?.username && <span className="truncate text-muted">@{author.username}</span>}
      {author?.verified && <span className="text-brand-text">✓</span>}
      <span className="ml-auto shrink-0 text-xs text-muted">{extra}</span>
    </div>
  )
}

function Avatar({ src, platform, size }: { src: string | null; platform: string; size: string }) {
  if (!src) return <PlatformBadge platform={platform} size="sm" />
  return <img src={src} alt="" className={`${size} shrink-0 rounded-full bg-subtle object-cover`} referrerPolicy="no-referrer" loading="lazy" />
}
