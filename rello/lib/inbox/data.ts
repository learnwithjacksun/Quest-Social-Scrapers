import 'server-only'
import { safeHref } from '@/lib/safe'
import type { Zernio } from '@/lib/zernio/api'

/**
 * Zernio's inbox (the comments on the person's posts, and their direct messages), reduced to what the Inbox page
 * shows. Anything missing or odd is dropped, never thrown on, and every piece of text is kept as plain text.
 */

const str = (v: unknown, max = 4000): string | null => (typeof v === 'string' && v.trim() ? v.slice(0, max) : null)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const img = (v: unknown): string | null => {
  const link = safeHref(v)
  return link?.startsWith('https://') ? link : null
}
const time = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)
/** What a post, comment, account or conversation id from Zernio looks like (LinkedIn's hold ':', '(' and ','). Checked on the way in and on the way out. */
export const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w:.,()@|-]{1,300}$/.test(v)
/** A paging cursor from Zernio: opaque, so only its size and characters are checked. */
export const isCursor = (v: unknown): v is string => typeof v === 'string' && /^[\x21-\x7e]{1,1000}$/.test(v)

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

// ---------------------------------------------------------------- comments

/** The platforms Zernio can list comments for. */
export const COMMENT_PLATFORMS = ['instagram', 'facebook', 'youtube', 'threads', 'twitter', 'tiktok', 'linkedin', 'bluesky', 'reddit'] as const
export type CommentPlatform = (typeof COMMENT_PLATFORMS)[number]
export const isCommentPlatform = (v: unknown): v is CommentPlatform => typeof v === 'string' && (COMMENT_PLATFORMS as readonly string[]).includes(v)

/** One of the person's posts, with how many comments it has. */
export type CommentPost = {
  id: string
  platform: string
  accountId: string
  accountName: string | null
  text: string | null
  picture: string | null
  permalink: string | null
  createdAt: string | null
  commentCount: number
  likeCount: number
}
export type CommentPostPage = { posts: CommentPost[]; nextCursor: string | null; failedAccounts: number }

export async function listCommentPosts(zernio: Zernio, opts: { platform?: CommentPlatform; accountId?: string; cursor?: string; limit?: number; minComments?: number }): Promise<CommentPostPage> {
  const res = (
    await zernio.comments.listInboxComments({
      query: {
        ...(opts.platform ? { platform: opts.platform } : {}),
        ...(opts.accountId ? { accountId: opts.accountId } : {}),
        ...(opts.cursor ? { cursor: opts.cursor } : {}),
        limit: opts.limit ?? 20,
        minComments: opts.minComments ?? 1,
        sortBy: 'date',
        sortOrder: 'desc',
        view: 'summary',
      },
    })
  ).data as { data?: unknown[]; pagination?: { nextCursor?: unknown }; meta?: { accountsFailed?: unknown } } | undefined
  const posts = (res?.data ?? []).flatMap((raw): CommentPost[] => {
    const p = rec(raw)
    const id = str(p.id, 300)
    const accountId = str(p.accountId, 100)
    const platform = str(p.platform, 30)
    if (!id || !accountId || !platform) return []
    return [
      {
        id, platform, accountId,
        accountName: str(p.accountUsername, 100),
        text: str(p.content, 400),
        picture: img(p.picture),
        permalink: img(p.permalink),
        createdAt: time(p.createdTime),
        commentCount: num(p.commentCount),
        likeCount: num(p.likeCount),
      },
    ]
  })
  const next = str(res?.pagination?.nextCursor, 1000)
  return { posts, nextCursor: next, failedAccounts: num(res?.meta?.accountsFailed) }
}

export type CommentRow = {
  id: string
  text: string
  authorName: string
  authorHandle: string | null
  authorPicture: string | null
  /** the comment was written by the account itself */
  mine: boolean
  createdAt: string | null
  likeCount: number
  replyCount: number
  canReply: boolean
  canDelete: boolean
  canHide: boolean
  canLike: boolean
  hidden: boolean
  liked: boolean
  replies: CommentRow[]
}

function toComment(raw: unknown, depth = 0): CommentRow | null {
  const c = rec(raw)
  const id = str(c.id, 300)
  if (!id) return null
  const from = rec(c.from)
  const text = str(c.message, 4000) ?? ''
  const replies = depth < 1 && Array.isArray(c.replies) ? c.replies.flatMap((r) => { const row = toComment(r, depth + 1); return row ? [row] : [] }) : []
  return {
    id, text,
    authorName: str(from.name, 100) ?? str(from.username, 100) ?? 'Someone',
    authorHandle: str(from.username, 100),
    authorPicture: img(from.picture),
    mine: from.isOwner === true,
    createdAt: time(c.createdTime),
    likeCount: num(c.likeCount),
    replyCount: num(c.replyCount),
    canReply: c.canReply !== false,
    canDelete: c.canDelete === true,
    canHide: c.canHide === true,
    canLike: c.canLike === true,
    hidden: c.isHidden === true,
    liked: c.isLiked === true,
    replies,
  }
}

export type PostComments = { comments: CommentRow[]; nextCursor: string | null; hasMore: boolean }

export async function loadPostComments(zernio: Zernio, opts: { postId: string; accountId: string; cursor?: string }): Promise<PostComments> {
  const res = (
    await zernio.comments.getInboxPostComments({
      path: { postId: opts.postId },
      query: { accountId: opts.accountId, limit: 30, view: 'full', ...(opts.cursor ? { cursor: opts.cursor } : {}) },
    })
  ).data as { comments?: unknown[]; pagination?: { hasMore?: boolean; cursor?: unknown } } | undefined
  const comments = (res?.comments ?? []).flatMap((c) => { const row = toComment(c); return row ? [row] : [] })
  return { comments, nextCursor: str(res?.pagination?.cursor, 1000), hasMore: res?.pagination?.hasMore === true }
}

// ---------------------------------------------------------------- messages

export const MESSAGE_PLATFORMS = ['instagram', 'facebook', 'twitter', 'bluesky', 'reddit', 'telegram'] as const
export type MessagePlatform = (typeof MESSAGE_PLATFORMS)[number]
export const isMessagePlatform = (v: unknown): v is MessagePlatform => typeof v === 'string' && (MESSAGE_PLATFORMS as readonly string[]).includes(v)

export type Conversation = {
  id: string
  platform: string
  accountId: string
  accountName: string | null
  who: string
  picture: string | null
  last: string | null
  updatedAt: string | null
  unread: number
  archived: boolean
}
export type ConversationPage = { conversations: Conversation[]; nextCursor: string | null; failedAccounts: number }

export async function listConversations(zernio: Zernio, opts: { platform?: MessagePlatform; accountId?: string; cursor?: string; unreadOnly?: boolean; archived?: boolean }): Promise<ConversationPage> {
  const res = (
    await zernio.messages.listInboxConversations({
      query: {
        ...(opts.platform ? { platform: opts.platform } : {}),
        ...(opts.accountId ? { accountId: opts.accountId } : {}),
        ...(opts.cursor ? { cursor: opts.cursor } : {}),
        ...(opts.unreadOnly ? { unread: true } : {}),
        status: opts.archived ? 'archived' : 'active',
        limit: 25,
        sortOrder: 'desc',
      },
    })
  ).data as { data?: unknown[]; pagination?: { nextCursor?: unknown }; meta?: { accountsFailed?: unknown } } | undefined
  const conversations = (res?.data ?? []).flatMap((raw): Conversation[] => {
    const c = rec(raw)
    const id = str(c.id, 300)
    const accountId = str(c.accountId, 100)
    const platform = str(c.platform, 30)
    if (!id || !accountId || !platform) return []
    return [
      {
        id, platform, accountId,
        accountName: str(c.accountUsername, 100),
        who: str(c.participantName, 100) ?? 'Someone',
        picture: img(c.participantPicture),
        last: str(c.lastMessage, 300),
        updatedAt: time(c.updatedTime) ?? time(c.updatedAt),
        unread: Math.max(0, num(c.unreadCount)),
        archived: c.status === 'archived',
      },
    ]
  })
  return { conversations, nextCursor: str(res?.pagination?.nextCursor, 1000), failedAccounts: num(res?.meta?.accountsFailed) }
}

export type ChatMessage = {
  id: string
  text: string | null
  mine: boolean
  sender: string | null
  at: string | null
  attachments: { kind: string; url: string | null; name: string | null }[]
  note: string | null
}

export type Chat = { messages: ChatMessage[]; nextCursor: string | null; hasMore: boolean }

export async function loadChat(zernio: Zernio, opts: { conversationId: string; accountId: string; cursor?: string }): Promise<Chat> {
  const res = (
    await zernio.messages.getInboxConversationMessages({
      path: { conversationId: opts.conversationId },
      query: { accountId: opts.accountId, limit: 50, sortOrder: 'desc', ...(opts.cursor ? { cursor: opts.cursor } : {}) },
    })
  ).data as { messages?: unknown[]; pagination?: { hasMore?: boolean; nextCursor?: unknown } } | undefined
  const rows = (res?.messages ?? []).flatMap((raw): ChatMessage[] => {
    const m = rec(raw)
    const id = str(m.id, 300)
    if (!id) return []
    const attachments = (Array.isArray(m.attachments) ? m.attachments : []).slice(0, 8).map((a) => {
      const att = rec(a)
      return { kind: str(att.type, 20) ?? 'file', url: img(att.url), name: str(att.filename, 120) }
    })
    const story = rec(m.storyReply)
    return [
      {
        id,
        text: str(m.message, 4000),
        mine: m.direction === 'outgoing',
        sender: str(m.senderName, 100),
        at: time(m.createdAt),
        attachments,
        note: m.isStoryMention === true ? 'Mentioned you in their story' : str(story.storyId, 10) ? 'Replied to your story' : m.contentNotRetained === true ? 'This message isn’t kept by the platform' : null,
      },
    ]
  })
  // the newest page first from Zernio; shown oldest-first, like a chat
  return { messages: rows.reverse(), nextCursor: str(res?.pagination?.nextCursor, 1000), hasMore: res?.pagination?.hasMore === true }
}

export async function unreadMessages(zernio: Zernio): Promise<number | null> {
  try {
    const res = (await zernio.messages.getInboxUnreadCount()).data as { data?: { unreadConversations?: unknown } } | undefined
    return num(res?.data?.unreadConversations)
  } catch {
    return null
  }
}
