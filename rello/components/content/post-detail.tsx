import { ArrowUpRight01Icon, Comment01Icon, Download02Icon, FavouriteIcon, PencilEdit02Icon, ViewIcon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { CommentRow } from '@/components/explore/comment-row'
import { MoreComments } from '@/components/explore/load-more'
import { RemoteImg } from '@/components/explore/remote-img'
import { SaveButton } from '@/components/explore/save-button'
import { Verified } from '@/components/explore/verified'
import { Panel } from '@/components/overview/panel'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/error-note'
import { Icon } from '@/components/ui/icon'
import { typeEnabled } from '@/lib/explore/catalog'
import { composeHref, creatorHref, downloadHref, searchHref } from '@/lib/explore/params'
import { PLATFORM_LABELS, type Comment, type Page, type Post } from '@/lib/explore/types'
import { clock, compact, safeHref } from '@/lib/safe'

/** One post in full: its pictures, text, numbers, comments, and what to do with it. All text is shown as text. */
export function PostDetail({
  post, canPost, saved, comments, commentsError,
}: {
  post: Post
  canPost: boolean
  saved: boolean
  comments: Page<Comment> | null
  commentsError?: string
}) {
  const link = safeHref(post.url)
  const author = post.author
  const stats = [
    { icon: ViewIcon, label: 'Views', value: compact(post.stats.views) },
    { icon: FavouriteIcon, label: 'Likes', value: compact(post.stats.likes) },
    { icon: Comment01Icon, label: 'Comments', value: compact(post.stats.comments) },
  ].filter((s) => s.value)
  const more = [
    ['Shares', compact(post.stats.shares)],
    ['Reposts', compact(post.stats.reposts)],
    ['Quotes', compact(post.stats.quotes)],
    ['Saves', compact(post.stats.saves)],
  ].filter(([, v]) => v)
  const pictures = post.media.map((m) => m.thumbnail ?? (m.type === 'image' ? m.url : null)).filter((u): u is string => !!u)
  const hero = post.thumbnail ?? pictures[0]
  const when = post.created_text ?? post.created_at?.slice(0, 10)
  const length = clock(post.duration_seconds)
  const canTag = typeEnabled('hashtag', [post.platform])

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
      <div className="space-y-3 lg:col-span-2">
        <div className="relative overflow-hidden rounded-lg bg-surface">
          {hero ? <RemoteImg src={hero} className="max-h-[32rem] w-full object-contain" /> : <div className="flex aspect-video items-center justify-center text-muted">No preview</div>}
          <span className="absolute top-2 left-2">
            <PlatformBadge platform={post.platform} size="md" />
          </span>
          {length && <span className="absolute right-2 bottom-2 rounded bg-black/70 px-1.5 py-0.5 text-xs font-medium text-white">{length}</span>}
        </div>
        {pictures.length > 1 && (
          <ul className="grid grid-cols-4 gap-2">
            {pictures.slice(0, 8).map((src, i) => (
              <li key={`${src}-${i}`} className="aspect-square overflow-hidden rounded bg-surface">
                <RemoteImg src={src} className="h-full w-full object-cover" />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="min-w-0 space-y-4 lg:col-span-3">
        <Card className="space-y-4 p-4 sm:p-5">
          {author && (
            <Link href={creatorHref({ url: author.url, platform: post.platform, username: author.username })} className="flex min-w-0 items-center gap-3 rounded-md hover:opacity-80">
              <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-subtle">
                <RemoteImg src={author.avatar} className="h-full w-full object-cover" />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 text-sm font-semibold">
                  <span className="truncate">{author.name ?? author.username}</span>
                  {author.verified && <Verified />}
                </span>
                <span className="block truncate text-xs text-muted">
                  {author.username ? `@${author.username}` : PLATFORM_LABELS[post.platform]}
                  {when ? ` · ${when}` : ''}
                </span>
              </span>
            </Link>
          )}

          {post.title && <h2 className="text-lg font-bold break-words">{post.title}</h2>}
          {post.text && <p className="text-sm break-words whitespace-pre-line">{post.text}</p>}

          {stats.length > 0 && (
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {stats.map((s) => (
                <li key={s.label} className="flex items-center gap-1.5 text-sm">
                  <Icon icon={s.icon} size={16} className="text-muted" />
                  <span className="font-semibold">{s.value}</span>
                  <span className="text-muted">{s.label.toLowerCase()}</span>
                </li>
              ))}
              {more.map(([label, value]) => (
                <li key={label} className="text-sm">
                  <span className="font-semibold">{value}</span> <span className="text-muted">{label!.toLowerCase()}</span>
                </li>
              ))}
            </ul>
          )}

          {post.hashtags.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {post.hashtags.slice(0, 20).map((tag) => (
                <li key={tag}>
                  {canTag ? (
                    <Link href={searchHref({ platforms: [post.platform], type: 'hashtag', q: tag })} className="inline-flex rounded bg-subtle px-2 py-1 text-xs font-medium hover:bg-strong">
                      #{tag}
                    </Link>
                  ) : (
                    <span className="inline-flex rounded bg-subtle px-2 py-1 text-xs font-medium">#{tag}</span>
                  )}
                </li>
              ))}
            </ul>
          )}

          {link && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Link href={downloadHref(link)} className={buttonClass('primary', 'md')}>
                <Icon icon={Download02Icon} />
                Download
              </Link>
              {canPost && (
                <Link href={composeHref(link)} className={buttonClass('secondary', 'md')}>
                  <Icon icon={PencilEdit02Icon} />
                  Post
                </Link>
              )}
              <SaveButton post={post} saved={saved} />
              <a href={link} target="_blank" rel="noopener noreferrer" className={buttonClass('ghost', 'md')}>
                Open on {PLATFORM_LABELS[post.platform]}
                <Icon icon={ArrowUpRight01Icon} size={16} />
              </a>
            </div>
          )}
        </Card>

        <Panel title="Comments" subtitle={post.stats.comments !== null ? `${compact(post.stats.comments)} on ${PLATFORM_LABELS[post.platform]}` : undefined}>
          {commentsError ? (
            <ErrorNote message={commentsError} />
          ) : !comments || comments.items.length === 0 ? (
            <p className="text-sm text-muted">No comments to show.</p>
          ) : (
            <>
              <ul className="divide-y divide-strong/60">
                {comments.items.map((c, i) => (
                  <CommentRow key={`${c.id ?? i}-${i}`} comment={c} />
                ))}
              </ul>
              {comments.hasMore && comments.cursor && link && <MoreComments url={link} cursor={comments.cursor} />}
            </>
          )}
        </Panel>
      </div>
    </div>
  )
}
