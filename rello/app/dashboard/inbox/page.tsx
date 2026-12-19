import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { CommentsView, type CommentsData } from '@/components/inbox/comments-view'
import { MessagesView, type MessagesData } from '@/components/inbox/messages-view'
import { LinkTabs } from '@/components/explore/tabs'
import { PageTitle } from '@/components/page-title'
import { ZernioProblemView } from '@/components/zernio/gate'
import { first } from '@/components/zernio/notice'
import { getSession } from '@/lib/auth/session'
import {
  isCommentPlatform, isCursor, isId, listCommentPosts, listConversations, loadChat, loadPostComments, unreadMessages,
} from '@/lib/inbox/data'
import { loadZernio, section } from '@/lib/zernio/api'

export const metadata: Metadata = { title: 'Inbox' }

export default function InboxPage({ searchParams }: PageProps<'/dashboard/inbox'>) {
  return (
    <div className="space-y-6">
      <div>
        <PageTitle>Inbox</PageTitle>
        <p className="mt-1 text-sm text-muted">Comments on your posts and direct messages, from all your connected accounts.</p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <InboxLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

const BASE = '/dashboard/inbox'
const link = (params: Record<string, string | undefined | null>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value)
  const text = search.toString()
  return text ? `${BASE}?${text}` : BASE
}

const VIEWS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'archived', label: 'Archived' },
] as const

async function InboxLoader({ searchParams }: { searchParams: PageProps<'/dashboard/inbox'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const query = await searchParams
  const tab = first(query.tab) === 'messages' ? 'messages' : 'comments'
  const cursor = first(query.cursor)
  const listCursor = isCursor(cursor) ? cursor : undefined

  if (tab === 'comments') {
    const post = first(query.post)
    const account = first(query.account)
    const platform = first(query.p)
    const selected = isId(post) && isId(account) && isCommentPlatform(platform) ? { postId: post, accountId: account, platform } : null
    const more = first(query.cc)
    const commentCursor = isCursor(more) ? more : undefined

    const loaded = await loadZernio(session.email, 'messaging', async (zernio) => {
      const [list, unread, thread] = await Promise.all([
        listCommentPosts(zernio, { cursor: listCursor }),
        unreadMessages(zernio),
        selected ? section(() => loadPostComments(zernio, { postId: selected.postId, accountId: selected.accountId, cursor: commentCursor })) : null,
      ])
      return { list, unread, thread }
    })
    if (loaded.state === 'blocked') return <><Tabs tab={tab} unread={null} /><ZernioProblemView problem={loaded.problem} what="show and answer your comments and messages" /></>
    const { list, unread, thread } = loaded.data

    const keep = { cursor: listCursor }
    const data: CommentsData = {
      posts: list.posts,
      nextHref: list.nextCursor ? link({ ...keep, cursor: list.nextCursor }) : null,
      failedAccounts: list.failedAccounts,
      thread,
      selected,
      moreCommentsHref: thread && 'data' in thread && thread.data.hasMore && thread.data.nextCursor && selected
        ? link({ ...keep, post: selected.postId, account: selected.accountId, p: selected.platform, cc: thread.data.nextCursor })
        : null,
      postHref: (p) => link({ ...keep, post: p.id, account: p.accountId, p: p.platform }),
      listHref: link(keep),
    }
    return <><Tabs tab={tab} unread={unread} /><CommentsView data={data} /></>
  }

  // messages
  const rawView = first(query.view)
  const view = VIEWS.find((v) => v.id === rawView)?.id ?? 'all'
  const conv = first(query.conv)
  const account = first(query.account)
  const selected = isId(conv) && isId(account) ? { conversationId: conv, accountId: account } : null
  const earlier = first(query.mc)
  const chatCursor = isCursor(earlier) ? earlier : undefined

  const loaded = await loadZernio(session.email, 'messaging', async (zernio) => {
    const [list, unread, chat] = await Promise.all([
      listConversations(zernio, { cursor: listCursor, unreadOnly: view === 'unread', archived: view === 'archived' }),
      unreadMessages(zernio),
      selected ? section(() => loadChat(zernio, { conversationId: selected.conversationId, accountId: selected.accountId, cursor: chatCursor })) : null,
    ])
    return { list, unread, chat }
  })
  if (loaded.state === 'blocked') return <><Tabs tab={tab} unread={null} /><ZernioProblemView problem={loaded.problem} what="show and answer your comments and messages" /></>
  const { list, unread, chat } = loaded.data

  const keep = { tab: 'messages', view: view === 'all' ? undefined : view, cursor: listCursor }
  const open = selected ? list.conversations.find((c) => c.id === selected.conversationId && c.accountId === selected.accountId) : undefined
  const data: MessagesData = {
    conversations: list.conversations,
    nextHref: list.nextCursor ? link({ ...keep, cursor: list.nextCursor }) : null,
    failedAccounts: list.failedAccounts,
    chat,
    selected,
    moreHref: chat && 'data' in chat && chat.data.hasMore && chat.data.nextCursor && selected
      ? link({ ...keep, conv: selected.conversationId, account: selected.accountId, mc: chat.data.nextCursor })
      : null,
    conversationHref: (c) => link({ ...keep, conv: c.id, account: c.accountId }),
    listHref: link(keep),
    openSummary: null,
    filters: VIEWS.map((v) => ({ href: link({ tab: 'messages', view: v.id === 'all' ? undefined : v.id }), label: v.label, active: v.id === view })),
    view,
  }
  return <><Tabs tab={tab} unread={unread} /><MessagesView data={data} unreadOpen={(open?.unread ?? 0) > 0} /></>
}

function Tabs({ tab, unread }: { tab: 'comments' | 'messages'; unread: number | null }) {
  return (
    <LinkTabs
      label="Inbox"
      tabs={[
        { href: BASE, label: 'Comments', active: tab === 'comments' },
        {
          href: link({ tab: 'messages' }),
          label: (
            <>
              Messages
              {unread ? <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-semibold text-white" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span> : null}
            </>
          ),
          active: tab === 'messages',
        },
      ]}
    />
  )
}
