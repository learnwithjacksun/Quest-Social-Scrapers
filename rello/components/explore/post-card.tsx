import { Comment01Icon, Download02Icon, FavouriteIcon, PencilEdit02Icon, PlayIcon, ViewIcon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { RemoteImg } from '@/components/explore/remote-img'
import { SaveButton } from '@/components/explore/save-button'
import { Verified } from '@/components/explore/verified'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'
import { composeHref, contentHref, downloadHref } from '@/lib/explore/params'
import { PLATFORM_LABELS, type Post } from '@/lib/explore/types'
import { clock, compact, safeHref } from '@/lib/safe'

const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

function when(post: Post): string | undefined {
  if (post.created_text) return post.created_text
  if (!post.created_at) return undefined
  const d = new Date(post.created_at)
  return Number.isNaN(d.getTime()) ? undefined : date.format(d)
}

/**
 * One post in a grid of results: picture, who and what, the numbers, and the four things to do with it:
 * open its page, download it, post it to your own accounts (only when Zernio is linked with accounts), save it.
 * Not a client component: it renders on the server and inside the client "load more" list alike.
 */
export function PostCard({ post, canPost, saved = false }: { post: Post; canPost: boolean; saved?: boolean }) {
  const link = safeHref(post.url)
  const heading = post.title ?? post.text ?? 'Post'
  const body = post.title && post.text ? post.text : null
  const name = post.author?.name ?? post.author?.username ?? PLATFORM_LABELS[post.platform]
  const stats = [
    { icon: ViewIcon, label: 'views', value: compact(post.stats.views) },
    { icon: FavouriteIcon, label: 'likes', value: compact(post.stats.likes) },
    { icon: Comment01Icon, label: 'comments', value: compact(post.stats.comments) },
  ].filter((s) => s.value)
  const length = clock(post.duration_seconds)
  const posted = when(post)

  const inner = (
    <>
      <div className="relative aspect-[4/3] overflow-hidden bg-subtle">
        <RemoteImg src={post.thumbnail ?? post.media[0]?.thumbnail ?? post.media[0]?.url} className="h-full w-full object-cover" />
        <span className="absolute top-2 left-2">
          <PlatformBadge platform={post.platform} size="sm" />
        </span>
        {length && (
          <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-xs font-medium text-white">
            <Icon icon={PlayIcon} size={10} />
            {length}
          </span>
        )}
        {post.type === 'carousel' && (
          <span className="absolute right-2 bottom-2 rounded bg-black/70 px-1.5 py-0.5 text-xs font-medium text-white">
            {post.media.length > 1 ? `${post.media.length} items` : 'Album'}
          </span>
        )}
      </div>
      <div className="min-w-0 space-y-1 px-3 pt-3">
        <p className="line-clamp-2 text-sm font-semibold break-words">{heading}</p>
        {body && <p className="line-clamp-2 text-xs break-words text-muted">{body}</p>}
      </div>
    </>
  )

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-lg bg-surface">
      {link ? (
        <Link href={contentHref(link)} className="block rounded-lg focus-visible:outline-2 focus-visible:outline-brand" aria-label={`Open ${heading.slice(0, 80)}`}>
          {inner}
        </Link>
      ) : (
        <div>{inner}</div>
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-2 px-3 pt-1 pb-3">
        <p className="flex min-w-0 items-center gap-1 text-xs text-muted">
          <span className="truncate">{name}</span>
          {post.author?.verified && <Verified />}
          {posted && <span className="shrink-0">· {posted}</span>}
        </p>
        {stats.length > 0 && (
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
            {stats.map((s) => (
              <li key={s.label} className="inline-flex items-center gap-1" title={s.label}>
                <Icon icon={s.icon} size={13} />
                {s.value}
                <span className="sr-only">{s.label}</span>
              </li>
            ))}
          </ul>
        )}
        {link && (
          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
            <Link href={downloadHref(link)} className={buttonClass('secondary', 'sm', 'flex-1')}>
              <Icon icon={Download02Icon} size={16} />
              Download
            </Link>
            {canPost && (
              <Link href={composeHref(link)} className={buttonClass('secondary', 'sm', 'flex-1')}>
                <Icon icon={PencilEdit02Icon} size={16} />
                Post
              </Link>
            )}
            <SaveButton post={post} saved={saved} />
          </div>
        )}
      </div>
    </article>
  )
}
