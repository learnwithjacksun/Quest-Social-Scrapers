import { ArrowUpRight01Icon } from '@hugeicons/core-free-icons'
import { POST_GRID } from '@/components/explore/grid'
import { MorePosts, type PostSource } from '@/components/explore/load-more'
import { PostCard } from '@/components/explore/post-card'
import { RemoteImg } from '@/components/explore/remote-img'
import { Verified } from '@/components/explore/verified'
import { EmptyState } from '@/components/overview/panel'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/error-note'
import { Icon } from '@/components/ui/icon'
import { PLATFORM_LABELS, type Creator, type Page, type Post } from '@/lib/explore/types'
import { compact, safeHref } from '@/lib/safe'

/** A creator: who they are and how big, then their latest posts. */
export function CreatorDetail({
  creator, posts, postsError, source, canPost, saved,
}: {
  creator: Creator
  posts: Page<Post> | null
  postsError?: string
  source: Extract<PostSource, { kind: 'creator' }>
  canPost: boolean
  saved: Set<string>
}) {
  const link = safeHref(creator.url)
  const numbers = [
    ['Followers', compact(creator.followers)],
    ['Following', compact(creator.following)],
    ['Posts', compact(creator.posts)],
    ['Likes', compact(creator.likes)],
  ].filter(([, v]) => v)
  return (
    <div className="space-y-6">
      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:p-5">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-subtle">
          <RemoteImg src={creator.avatar} className="h-full w-full object-cover" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-xl font-bold">
              <span className="truncate">{creator.name ?? creator.username}</span>
              {creator.verified && <Verified />}
            </h2>
            <p className="flex items-center gap-2 text-sm text-muted">
              <PlatformBadge platform={creator.platform} size="sm" />
              {creator.username ? `@${creator.username}` : PLATFORM_LABELS[creator.platform]}
            </p>
          </div>
          {creator.bio && <p className="text-sm break-words whitespace-pre-line">{creator.bio}</p>}
          {numbers.length > 0 && (
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {numbers.map(([label, value]) => (
                <li key={label}>
                  <span className="font-semibold">{value}</span> <span className="text-muted">{label!.toLowerCase()}</span>
                </li>
              ))}
            </ul>
          )}
          {link && (
            <a href={link} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm', 'mt-1')}>
              Open on {PLATFORM_LABELS[creator.platform]}
              <Icon icon={ArrowUpRight01Icon} size={14} />
            </a>
          )}
        </div>
      </Card>

      <section aria-label="Posts">
        <h2 className="mb-3 text-base font-semibold">Latest posts</h2>
        {postsError ? (
          <ErrorNote message={postsError} />
        ) : !posts || posts.items.length === 0 ? (
          <EmptyState icon={ArrowUpRight01Icon} title="No posts to show" body="This account has no public posts, or the platform didn’t return any." />
        ) : (
          <>
            <div className={POST_GRID}>
              {posts.items.map((post, i) => (
                <PostCard key={`${post.url ?? post.id ?? i}-${i}`} post={post} canPost={canPost} saved={!!post.url && saved.has(post.url)} />
              ))}
            </div>
            {posts.hasMore && posts.cursor && <MorePosts source={source} cursor={posts.cursor} canPost={canPost} />}
          </>
        )}
      </section>
    </div>
  )
}
