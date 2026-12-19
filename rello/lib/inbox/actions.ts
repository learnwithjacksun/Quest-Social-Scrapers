'use server'

import { z } from 'zod'
import { getSession } from '@/lib/auth/session'
import { failureMessage } from '@/lib/explore/gateway'
import { isId } from '@/lib/inbox/data'
import { takeWriteTurn } from '@/lib/rate-limit'
import { withZernio } from '@/lib/zernio/api'

/**
 * What a person can do in the Inbox: answer, hide, like or delete a comment, send a private message to a commenter, answer
 * a direct message, mark it read or archive it. Server Actions are public POST endpoints, so each one checks who is
 * asking, checks every value, and answers with a short result (never a thrown error, never a Zernio body).
 */

type Result = { ok: true } | { ok: false; error: string }

// ids come from Zernio's own answers: a platform's post ids can hold ":", "(", ")" and "," (LinkedIn), but nothing else odd
const id = z.string().refine(isId)
const text = z.string().trim().min(1, 'Write a message first.').max(2000, 'That message is too long.')

async function run<T extends z.ZodType>(schema: T, value: unknown, fn: (email: string, input: z.infer<T>) => Promise<unknown>): Promise<Result> {
  try {
    const session = await getSession()
    if (!session) return { ok: false, error: 'Sign in again to continue.' }
    const parsed = schema.safeParse(value)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      // only the message's own wording is for the person; anything else was not typed by them
      return { ok: false, error: issue?.path.includes('message') ? issue.message : 'That isn’t valid.' }
    }
    // Zernio has its own limits; this only stops a runaway click
    takeWriteTurn(session.email)
    await fn(session.email, parsed.data)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: failureMessage(error) }
  }
}

const thread = z.object({ accountId: id, postId: id, commentId: id })

/** Answers a comment (with `commentId`), or comments on the post itself (without). */
export async function replyToComment(value: { accountId: string; postId: string; commentId?: string; message: string }): Promise<Result> {
  return run(z.object({ accountId: id, postId: id, commentId: id.optional(), message: text }), value, (email, v) =>
    withZernio(email, 'messaging', (zernio) => zernio.comments.replyToInboxPost({ path: { postId: v.postId }, body: { accountId: v.accountId, message: v.message, ...(v.commentId ? { commentId: v.commentId } : {}) } }), true),
  )
}

const ACTIONS = ['hide', 'unhide', 'like', 'unlike', 'delete'] as const
export type CommentAction = (typeof ACTIONS)[number]

export async function moderateComment(value: { action: CommentAction; accountId: string; postId: string; commentId: string }): Promise<Result> {
  return run(thread.extend({ action: z.enum(ACTIONS) }), value, (email, v) =>
    withZernio(
      email,
      'messaging',
      async (zernio) => {
        const path = { postId: v.postId, commentId: v.commentId }
        const body = { accountId: v.accountId }
        switch (v.action) {
          case 'hide': return zernio.comments.hideInboxComment({ path, body })
          case 'unhide': return zernio.comments.unhideInboxComment({ path, body })
          case 'like': return zernio.comments.likeInboxComment({ path, body })
          case 'unlike': return zernio.comments.unlikeInboxComment({ path, body })
          case 'delete': return zernio.comments.deleteInboxComment({ path: { postId: v.postId }, query: { accountId: v.accountId, commentId: v.commentId } })
        }
      },
      true,
    ),
  )
}

/** A private message to someone who commented (Instagram and Facebook only: Zernio refuses the rest). */
export async function privateReply(value: { accountId: string; postId: string; commentId: string; message: string }): Promise<Result> {
  return run(thread.extend({ message: text }), value, (email, v) =>
    withZernio(email, 'messaging', (zernio) => zernio.comments.sendPrivateReplyToComment({ path: { postId: v.postId, commentId: v.commentId }, body: { accountId: v.accountId, message: v.message } }), true),
  )
}

const chat = z.object({ accountId: id, conversationId: id })

export async function sendMessage(value: { accountId: string; conversationId: string; message: string; idempotencyKey: string }): Promise<Result> {
  return run(chat.extend({ message: text, idempotencyKey: z.string().min(8).max(100) }), value, (email, v) =>
    withZernio(
      email,
      'messaging',
      // the key makes a double click (or a retry after a slow answer) one message, not two
      (zernio) => zernio.messages.sendInboxMessage({ path: { conversationId: v.conversationId }, body: { accountId: v.accountId, message: v.message }, headers: { 'Idempotency-Key': v.idempotencyKey } }),
      true,
    ),
  )
}

export async function markConversationRead(value: { accountId: string; conversationId: string }): Promise<Result> {
  return run(chat, value, (email, v) =>
    withZernio(email, 'messaging', (zernio) => zernio.messages.markConversationRead({ path: { conversationId: v.conversationId }, body: { accountId: v.accountId } }), true),
  )
}

export async function archiveConversation(value: { accountId: string; conversationId: string; archived: boolean }): Promise<Result> {
  return run(chat.extend({ archived: z.boolean() }), value, (email, v) =>
    withZernio(
      email,
      'messaging',
      (zernio) => zernio.messages.updateInboxConversation({ path: { conversationId: v.conversationId }, body: { accountId: v.accountId, status: v.archived ? 'archived' : 'active' } }),
      true,
    ),
  )
}
