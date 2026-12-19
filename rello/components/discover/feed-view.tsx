import { ArrowUpRight01Icon, Fire02Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { CreatorCard } from '@/components/explore/creator-card'
import { CREATOR_GRID, POST_GRID } from '@/components/explore/grid'
import { PostCard } from '@/components/explore/post-card'
import { EmptyState } from '@/components/overview/panel'
import { ErrorNote } from '@/components/ui/error-note'
import { Icon } from '@/components/ui/icon'
import { loadFeed } from '@/lib/explore/feeds'
import { searchHref } from '@/lib/explore/params'
import type { DiscoverState } from '@/lib/explore/params'
import { PLATFORM_LABELS, type Trend } from '@/lib/explore/types'
import { savedUrls } from '@/lib/library'
import { getPublishTargets } from '@/lib/publish/targets'
import { compact } from '@/lib/safe'

/** One platform's public feed: videos/posts as cards, trends as a ranked list. */
export async function FeedView({ email, state }: { email: string; state: DiscoverState }) {
  const [feed, targets] = await Promise.all([
    loadFeed(state.platform, state.source, state.region, state.place),
    getPublishTargets(email).catch(() => ({ canPost: false })),
  ])
  if (!feed.ok) return <ErrorNote message={feed.error} />
  if (!feed.posts.length && !feed.trends.length && !feed.creators.length) {
    return <EmptyState icon={Fire02Icon} title="Nothing here right now" body={`${PLATFORM_LABELS[state.platform]} didn’t return anything for this. Try another one.`} />
  }

  const saved = feed.posts.length ? await savedUrls(email, feed.posts.flatMap((p) => (p.url ? [p.url] : []))).catch(() => new Set<string>()) : new Set<string>()

  return (
    <div className="space-y-8">
      {feed.trends.length > 0 && <Trends trends={feed.trends} />}
      {feed.creators.length > 0 && (
        <section>
          <h2 className="mb-3 text-base font-semibold">Profiles to look out for</h2>
          <div className={CREATOR_GRID}>
            {feed.creators.map((c, i) => (
              <CreatorCard key={`${c.username ?? i}-${i}`} creator={c} />
            ))}
          </div>
        </section>
      )}
      {feed.posts.length > 0 && (
        <div className={POST_GRID}>
          {feed.posts.map((post, i) => (
            <PostCard key={`${post.url ?? post.id ?? i}-${i}`} post={post} canPost={targets.canPost} saved={!!post.url && saved.has(post.url)} />
          ))}
        </div>
      )}
    </div>
  )
}

function Trends({ trends }: { trends: Trend[] }) {
  const onX = trends[0]?.platform === 'twitter'
  return (
    <section>
      <h2 className="mb-3 text-base font-semibold">{onX ? 'What’s trending on X' : 'Trending searches'}</h2>
      {onX && <p className="mb-3 text-sm text-muted">X can’t be searched from Rello, so these open on X.</p>}
      <ol className={onX ? 'grid grid-cols-1 gap-2 md:grid-cols-2 2xl:grid-cols-3' : 'flex flex-wrap gap-2'}>
        {trends.map((t, i) => (
          <li key={`${t.label}-${i}`} className={onX ? '' : undefined}>
            {onX ? (
              <a
                href={`https://x.com/search?q=${encodeURIComponent(t.query)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center gap-3 rounded-lg bg-surface px-3 text-sm hover:bg-subtle"
              >
                <span className="w-6 shrink-0 text-xs text-muted tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{t.label}</span>
                {t.volume !== null && <span className="shrink-0 text-xs text-muted">{compact(t.volume)} posts</span>}
                <Icon icon={ArrowUpRight01Icon} size={14} className="shrink-0 text-muted" />
              </a>
            ) : (
              <Link
                href={searchHref({ platforms: [t.platform], type: 'keyword', q: t.query })}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-surface px-3 text-sm font-medium hover:bg-subtle sm:min-h-9"
              >
                {t.label}
                {t.kind === 'category' && <span className="rounded bg-subtle px-1.5 py-0.5 text-[11px] text-muted">category</span>}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
