'use client'

import { FavouriteIcon, Message01Icon, ViewIcon, ViewOffIcon } from '@hugeicons/core-free-icons'
import { useState } from 'react'
import { LocalTime } from '@/components/overview/local-time'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { moderateComment, privateReply, replyToComment, type CommentAction } from '@/lib/inbox/actions'
import type { CommentRow } from '@/lib/inbox/data'
import { Avatar } from './avatar'
import { ReplyBox } from './reply-box'
import { useAction } from './use-action'

/** Private replies (a direct message to someone who commented) exist on Instagram and Facebook only. */
const PRIVATE_REPLY = ['instagram', 'facebook']

type Where = { postId: string; accountId: string; platform: string }
type Panel = 'reply' | 'private' | null

const small = 'inline-flex min-h-11 items-center gap-1.5 rounded px-2 text-sm font-medium text-muted transition-colors hover:bg-subtle hover:text-ink disabled:opacity-50 sm:min-h-8'

/** One comment under one of the person's posts, with what can be done to it (and its replies underneath). */
export function CommentItem({ comment, where, nested = false }: { comment: CommentRow; where: Where; nested?: boolean }) {
  const [panel, setPanel] = useState<Panel>(null)
  const [asking, setAsking] = useState(false)
  const { pending, error, run } = useAction()
  const ids = { accountId: where.accountId, postId: where.postId, commentId: comment.id }

  const act = (action: CommentAction) => run(() => moderateComment({ action, ...ids }), () => setAsking(false))

  return (
    <li className="min-w-0">
      <div className={`flex gap-3 ${comment.hidden ? 'opacity-60' : ''}`}>
        <Avatar src={comment.authorPicture} name={comment.authorName} size={nested ? 28 : 36} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">{comment.authorName}</span>
            {comment.mine && <span className="rounded bg-brand/15 px-1.5 text-xs font-medium text-brand-text dark:bg-strong dark:text-white">You</span>}
            {comment.hidden && <span className="rounded bg-subtle px-1.5 text-xs font-medium text-muted">Hidden</span>}
            {comment.createdAt && <span className="text-xs text-muted"><LocalTime iso={comment.createdAt} /></span>}
          </div>
          <p className="mt-0.5 text-sm break-words whitespace-pre-line">{comment.text || 'No text'}</p>
          {comment.likeCount > 0 && <p className="mt-0.5 text-xs text-muted">{comment.likeCount} {comment.likeCount === 1 ? 'like' : 'likes'}</p>}

          <div className="-ml-2 mt-1 flex flex-wrap items-center gap-x-1">
            {comment.canReply && (
              <button type="button" className={small} onClick={() => setPanel(panel === 'reply' ? null : 'reply')} aria-expanded={panel === 'reply'}>
                Reply
              </button>
            )}
            {comment.canLike && (
              <button type="button" className={small} disabled={pending} onClick={() => act(comment.liked ? 'unlike' : 'like')} aria-pressed={comment.liked}>
                <Icon icon={FavouriteIcon} size={15} />
                {comment.liked ? 'Liked' : 'Like'}
              </button>
            )}
            {PRIVATE_REPLY.includes(where.platform) && !comment.mine && (
              <button type="button" className={small} onClick={() => setPanel(panel === 'private' ? null : 'private')} aria-expanded={panel === 'private'}>
                <Icon icon={Message01Icon} size={15} />
                Message privately
              </button>
            )}
            {comment.canHide && (
              <button type="button" className={small} disabled={pending} onClick={() => act(comment.hidden ? 'unhide' : 'hide')}>
                <Icon icon={comment.hidden ? ViewIcon : ViewOffIcon} size={15} />
                {comment.hidden ? 'Show' : 'Hide'}
              </button>
            )}
            {comment.canDelete && !asking && (
              <button type="button" className={small} onClick={() => setAsking(true)}>Delete</button>
            )}
            {asking && (
              <span className="flex flex-wrap items-center gap-2 pl-2">
                <span className="text-sm text-muted">Delete this comment?</span>
                <Button variant="danger" size="sm" busy={pending} onClick={() => act('delete')}>Delete</Button>
                <Button variant="ghost" size="sm" disabled={pending} onClick={() => setAsking(false)}>Keep</Button>
              </span>
            )}
          </div>
          {error && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{error}</p>}

          {panel === 'reply' && (
            <div className="mt-2">
              <ReplyBox
                label={`Reply to ${comment.authorName}`}
                placeholder={`Reply to ${comment.authorName}…`}
                submitLabel="Reply"
                send={(message) => replyToComment({ ...ids, message })}
                onSent={() => setPanel(null)}
                onCancel={() => setPanel(null)}
                autoFocus
              />
            </div>
          )}
          {panel === 'private' && (
            <div className="mt-2 space-y-1">
              <p className="text-xs text-muted">Only {comment.authorName} sees this, as a direct message.</p>
              <ReplyBox
                label={`Message ${comment.authorName} privately`}
                placeholder="Write a private message…"
                submitLabel="Send message"
                send={(message) => privateReply({ ...ids, message })}
                onSent={() => setPanel(null)}
                onCancel={() => setPanel(null)}
                autoFocus
              />
            </div>
          )}

          {comment.replies.length > 0 && (
            <ul className="mt-3 space-y-3 border-l-2 border-subtle pl-3 sm:pl-4">
              {comment.replies.map((reply) => (
                <CommentItem key={reply.id} comment={reply} where={where} nested />
              ))}
            </ul>
          )}
        </div>
      </div>
    </li>
  )
}
