import { ArrowLeft01Icon, ArrowUpRight01Icon, Comment01Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { RemoteImg } from '@/components/explore/remote-img'
import { LocalTime } from '@/components/overview/local-time'
import { EmptyState } from '@/components/overview/panel'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/error-note'
import { Icon } from '@/components/ui/icon'
import type { CommentPost, PostComments } from '@/lib/inbox/data'
import type { ZernioProblem } from '@/lib/zernio/api'
import { CommentItem } from './comment-item'

/** The Comments tab: your posts that have comments on the left, the comments of the open post on the right (one at a time on a phone). */

export type CommentsData = {
  posts: CommentPost[]
  nextHref: string | null
  failedAccounts: number
  /** the open post's comments (or why they couldn't load); null when no post is open */
  thread: { data: PostComments } | { error: ZernioProblem } | null
  selected: { postId: string; accountId: string; platform: string } | null
  /** where "Load more comments" goes, when the thread has more */
  moreCommentsHref: string | null
  /** links, built by the page so the view stays free of URL rules */
  postHref: (post: CommentPost) => string
  listHref: string
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function PostRowLink({ post, open, href }: { post: CommentPost; open: boolean; href: string }) {
  return (
    <Link
      href={href}
      aria-current={open ? 'true' : undefined}
      className={`flex min-w-0 gap-3 rounded-md p-3 transition-colors ${open ? 'bg-brand/15 dark:bg-strong' : 'hover:bg-subtle'}`}
    >
      <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md bg-subtle">
        <RemoteImg src={post.picture} className="h-full w-full object-cover" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <PlatformBadge platform={post.platform} size="sm" />
          <span className="truncate text-xs text-muted">{post.accountName ? `@${post.accountName.replace(/^@/, '')}` : ''}</span>
        </span>
        <span className="mt-0.5 line-clamp-2 block text-sm font-medium break-words">{post.text ?? 'Post without text'}</span>
        <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
          <Icon icon={Comment01Icon} size={13} />
          {plural(post.commentCount, 'comment')}
          {post.createdAt && <> · <LocalTime iso={post.createdAt} /></>}
        </span>
      </span>
    </Link>
  )
}

export function CommentsView({ data }: { data: CommentsData }) {
  const { posts, thread, selected } = data
  const open = selected ? posts.find((p) => p.id === selected.postId && p.accountId === selected.accountId) : undefined

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className={`min-w-0 space-y-2 ${selected ? 'hidden lg:block' : ''}`}>
        {data.failedAccounts > 0 && (
          <p className="rounded-md bg-subtle px-3 py-2 text-xs text-muted">
            {plural(data.failedAccounts, 'account')} didn’t answer, so some posts may be missing.
          </p>
        )}
        {posts.length === 0 ? (
          <EmptyState icon={Comment01Icon} title="No comments to answer" body="When people comment on your posts, they show up here." />
        ) : (
          <Card className="space-y-0.5 p-1.5">
            {posts.map((post) => (
              <PostRowLink key={`${post.accountId}:${post.id}`} post={post} open={post.id === selected?.postId && post.accountId === selected?.accountId} href={data.postHref(post)} />
            ))}
          </Card>
        )}
        {data.nextHref && (
          <Link href={data.nextHref} className={buttonClass('secondary', 'sm', 'w-full')}>Older posts</Link>
        )}
      </div>

      <div className={`min-w-0 ${selected ? '' : 'hidden lg:block'}`}>
        {!selected || !thread ? (
          <div className="hidden lg:block">
            <EmptyState icon={Comment01Icon} title="Pick a post" body="Choose a post on the left to read and answer its comments." />
          </div>
        ) : (
          <Card className="space-y-4 p-4 sm:p-5">
            <Link href={data.listHref} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-text hover:underline lg:hidden">
              <Icon icon={ArrowLeft01Icon} size={16} />
              All posts
            </Link>
            <div className="flex items-start gap-3">
              <PlatformBadge platform={selected.platform} />
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold">Comments</h2>
                {open?.text && <p className="line-clamp-2 text-sm break-words text-muted">{open.text}</p>}
              </div>
              {open?.permalink && (
                <a href={open.permalink} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>
                  Open post
                  <Icon icon={ArrowUpRight01Icon} size={15} />
                </a>
              )}
            </div>
            {'error' in thread ? (
              <ErrorNote message={thread.error.message} />
            ) : thread.data.comments.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">No comments on this post.</p>
            ) : (
              <ul className="space-y-5">
                {thread.data.comments.map((comment) => (
                  <CommentItem key={comment.id} comment={comment} where={{ postId: selected.postId, accountId: selected.accountId, platform: selected.platform }} />
                ))}
              </ul>
            )}
            {data.moreCommentsHref && (
              <Link href={data.moreCommentsHref} className={buttonClass('secondary', 'sm', 'w-full')}>More comments</Link>
            )}
          </Card>
        )}
      </div>
    </div>
  )
}
