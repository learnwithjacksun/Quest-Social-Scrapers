'use client'

import { Archive02Icon } from '@hugeicons/core-free-icons'
import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { archiveConversation, markConversationRead, sendMessage } from '@/lib/inbox/actions'
import { ReplyBox } from './reply-box'
import { useAction } from './use-action'

type Ids = { accountId: string; conversationId: string }

/** The box under a chat. Each message gets its own key, so a double click (or a retry) is one message, not two. */
export function MessageComposer({ ids }: { ids: Ids }) {
  // made when sending, and kept until the message went through, so a retry after a slow answer can't send it twice
  const key = useRef<string | null>(null)
  return (
    <ReplyBox
      label="Message"
      placeholder="Write a message…"
      submitLabel="Send"
      send={(message) => sendMessage({ ...ids, message, idempotencyKey: (key.current ??= crypto.randomUUID()) })}
      onSent={() => { key.current = null }}
    />
  )
}

/** Archive (or bring back) the chat, then go back to the list. */
export function ArchiveButton({ ids, archived, listHref }: { ids: Ids; archived: boolean; listHref: string }) {
  const router = useRouter()
  const { pending, error, run } = useAction()
  return (
    <span className="flex items-center gap-2">
      {error && <span role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</span>}
      <Button variant="secondary" size="sm" busy={pending} onClick={() => run(() => archiveConversation({ ...ids, archived: !archived }), () => router.replace(listHref))}>
        {!pending && <Icon icon={Archive02Icon} size={15} />}
        {archived ? 'Move to inbox' : 'Archive'}
      </Button>
    </span>
  )
}

/** Marks the open chat as read once it has been shown, so the unread dot in the list goes away. Renders nothing. */
export function MarkRead({ ids }: { ids: Ids }) {
  const router = useRouter()
  const done = useRef<string | null>(null)
  const { accountId, conversationId } = ids
  useEffect(() => {
    const id = `${accountId}:${conversationId}`
    if (done.current === id) return
    done.current = id
    void markConversationRead({ accountId, conversationId })
      .then((r) => { if (r.ok) router.refresh() })
      .catch(() => {})
  }, [accountId, conversationId, router])
  return null
}
