import { Clock01Icon, Video01Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { RemoteImg } from '@/components/explore/remote-img'
import { LocalTime } from '@/components/overview/local-time'
import { PlatformBadge } from '@/components/platform-badge'
import { StatusChip } from '@/components/posts/status-chip'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { ConfirmButton } from '@/components/ui/confirm-button'
import { Icon } from '@/components/ui/icon'
import { deletePost, retryPost } from '@/lib/posts/actions'
import type { PostRow } from '@/lib/posts/data'

const EDITABLE = ['draft', 'scheduled', 'failed']

/** One post in the list: what it says, where it goes, how it stands, and what can be done to it. */
export function PostItem({ post }: { post: PostRow }) {
  const platforms = [...new Set(post.targets.map((t) => t.platform))]
  const firstError = post.targets.find((t) => t.error)?.error
  const thumb = post.media.find((m) => m.type === 'image')?.url
  const href = `/dashboard/posts/${encodeURIComponent(post.id)}`
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-start">
      <Link href={href} className="relative block h-20 w-20 shrink-0 overflow-hidden rounded-md bg-subtle" aria-label="Open post" tabIndex={-1}>
        {thumb ? <RemoteImg src={thumb} className="h-full w-full object-cover" /> : post.media.length > 0 ? <span className="flex h-full w-full items-center justify-center text-muted"><Icon icon={Video01Icon} size={24} /></span> : null}
      </Link>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip status={post.status} />
          <span className="flex -space-x-1">
            {platforms.slice(0, 5).map((p) => (
              <span key={p} className="rounded-md ring-2 ring-surface">
                <PlatformBadge platform={p} size="sm" />
              </span>
            ))}
          </span>
          {post.when && (
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <Icon icon={Clock01Icon} size={13} />
              <LocalTime iso={post.when} />
            </span>
          )}
        </div>
        <Link href={href} className="block line-clamp-2 text-sm font-medium break-words hover:underline">
          {post.text || 'No text'}
        </Link>
        {firstError && <p className="line-clamp-2 text-xs break-words text-red-700 dark:text-red-300">{firstError}</p>}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Link href={href} className={buttonClass('secondary', 'sm')}>Details</Link>
          {EDITABLE.includes(post.status) && (
            <Link href={`/dashboard/compose?edit=${encodeURIComponent(post.id)}`} className={buttonClass('secondary', 'sm')}>Edit</Link>
          )}
          {(post.status === 'failed' || post.status === 'partial') && (
            <form action={retryPost}>
              <input type="hidden" name="post" value={post.id} />
              <button type="submit" className={buttonClass('primary', 'sm')}>Try again</button>
            </form>
          )}
          <ConfirmButton action={deletePost} fields={{ post: post.id, from: 'list' }} label="Delete" question="Delete this post?" />
        </div>
      </div>
    </Card>
  )
}
