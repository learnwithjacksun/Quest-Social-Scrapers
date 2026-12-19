import { FavouriteIcon } from '@hugeicons/core-free-icons'
import { RemoteImg } from '@/components/explore/remote-img'
import { Verified } from '@/components/explore/verified'
import { Icon } from '@/components/ui/icon'
import type { Comment } from '@/lib/explore/types'
import { compact } from '@/lib/safe'

/** One comment under a post. The text is shown as text, never as markup. */
export function CommentRow({ comment }: { comment: Comment }) {
  const likes = compact(comment.likes)
  const name = comment.author?.name ?? comment.author?.username ?? 'Someone'
  const when = comment.created_text ?? (comment.created_at ? comment.created_at.slice(0, 10) : undefined)
  return (
    <li className="flex gap-3 py-3">
      <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-subtle">
        <RemoteImg src={comment.author?.avatar} className="h-full w-full object-cover" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1 text-xs text-muted">
          <span className="truncate font-semibold text-ink">{name}</span>
          {comment.author?.verified && <Verified />}
          {when && <span className="shrink-0">· {when}</span>}
          {comment.pinned && <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 text-[11px]">Pinned</span>}
        </p>
        <p className="mt-0.5 text-sm break-words whitespace-pre-line">{comment.text}</p>
        {likes && (
          <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted">
            <Icon icon={FavouriteIcon} size={12} />
            {likes}
          </p>
        )}
      </div>
    </li>
  )
}
