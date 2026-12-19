import { ArrowLeft01Icon, Message01Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { LinkTabs, type TabItem } from '@/components/explore/tabs'
import { LocalTime } from '@/components/overview/local-time'
import { EmptyState } from '@/components/overview/panel'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/error-note'
import { Icon } from '@/components/ui/icon'
import { safeHref } from '@/lib/safe'
import type { Chat, Conversation } from '@/lib/inbox/data'
import type { ZernioProblem } from '@/lib/zernio/api'
import { Avatar } from './avatar'
import { ArchiveButton, MarkRead, MessageComposer } from './chat-actions'

/** The Messages tab: the conversations on the left, the open chat on the right (one at a time on a phone). */

export type MessagesData = {
  conversations: Conversation[]
  nextHref: string | null
  failedAccounts: number
  /** the open chat (or why it couldn't load); null when none is open */
  chat: { data: Chat } | { error: ZernioProblem } | null
  selected: { conversationId: string; accountId: string } | null
  moreHref: string | null
  conversationHref: (c: Conversation) => string
  listHref: string
  /** the chat the page opened, when the list page doesn't hold it */
  openSummary: Conversation | null
  /** All / Unread / Archived, built by the page */
  filters: TabItem[]
  view: 'all' | 'unread' | 'archived'
}

function ConversationLink({ c, open, href }: { c: Conversation; open: boolean; href: string }) {
  return (
    <Link
      href={href}
      aria-current={open ? 'true' : undefined}
      className={`flex min-w-0 items-center gap-3 rounded-md p-3 transition-colors ${open ? 'bg-brand/15 dark:bg-strong' : 'hover:bg-subtle'}`}
    >
      <span className="relative">
        <Avatar src={c.picture} name={c.who} size={40} />
        <span className="absolute -right-1 -bottom-1 rounded-md ring-2 ring-surface"><PlatformBadge platform={c.platform} size="sm" /></span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={`truncate text-sm ${c.unread > 0 ? 'font-bold' : 'font-medium'}`}>{c.who}</span>
          {c.updatedAt && <span className="shrink-0 text-xs text-muted"><LocalTime iso={c.updatedAt} /></span>}
        </span>
        <span className="flex items-center gap-2">
          <span className={`line-clamp-1 flex-1 text-sm break-words ${c.unread > 0 ? 'text-ink' : 'text-muted'}`}>{c.last ?? 'No messages yet'}</span>
          {c.unread > 0 && (
            <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-semibold text-white" aria-label={`${c.unread} unread`}>
              {c.unread > 99 ? '99+' : c.unread}
            </span>
          )}
        </span>
      </span>
    </Link>
  )
}

function Bubble({ m }: { m: Chat['messages'][number] }) {
  return (
    <li className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] min-w-0 rounded-lg px-3 py-2 text-sm ${m.mine ? 'bg-brand text-white' : 'bg-subtle text-ink'}`}>
        {m.note && <p className={`text-xs italic ${m.mine ? 'text-white/80' : 'text-muted'}`}>{m.note}</p>}
        {m.text && <p className="break-words whitespace-pre-line">{m.text}</p>}
        {m.attachments.map((a, i) => {
          const href = safeHref(a.url)
          return href ? (
            <a key={i} href={href} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center break-all underline sm:min-h-0 sm:block">
              {a.name ?? `Open ${a.kind}`}
            </a>
          ) : (
            <p key={i} className="text-xs italic opacity-80">{a.name ?? `A ${a.kind} was sent`}</p>
          )
        })}
        {m.at && <p className={`mt-1 text-[11px] ${m.mine ? 'text-white/70' : 'text-muted'}`}><LocalTime iso={m.at} /></p>}
      </div>
    </li>
  )
}

export function MessagesView({ data, unreadOpen }: { data: MessagesData; unreadOpen?: boolean }) {
  const { conversations, chat, selected } = data
  const open = selected ? (conversations.find((c) => c.id === selected.conversationId && c.accountId === selected.accountId) ?? data.openSummary) : null

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className={`min-w-0 space-y-2 ${selected ? 'hidden lg:block' : ''}`}>
        <LinkTabs label="Show" tabs={data.filters} />
        {data.failedAccounts > 0 && (
          <p className="rounded-md bg-subtle px-3 py-2 text-xs text-muted">
            {data.failedAccounts} {data.failedAccounts === 1 ? 'account' : 'accounts'} didn’t answer, so some conversations may be missing.
          </p>
        )}
        {conversations.length === 0 ? (
          <EmptyState
            icon={Message01Icon}
            title={data.view === 'unread' ? 'Nothing unread' : data.view === 'archived' ? 'Nothing archived' : 'No conversations'}
            body={data.view === 'unread' ? 'You’re all caught up.' : data.view === 'archived' ? 'Conversations you archive are kept here.' : 'Direct messages from Instagram, Facebook, X, Bluesky, Reddit and Telegram show up here.'}
          />
        ) : (
          <Card className="space-y-0.5 p-1.5">
            {conversations.map((c) => (
              <ConversationLink key={`${c.accountId}:${c.id}`} c={c} open={c.id === selected?.conversationId && c.accountId === selected?.accountId} href={data.conversationHref(c)} />
            ))}
          </Card>
        )}
        {data.nextHref && <Link href={data.nextHref} className={buttonClass('secondary', 'sm', 'w-full')}>Older conversations</Link>}
      </div>

      <div className={`min-w-0 ${selected ? '' : 'hidden lg:block'}`}>
        {!selected || !chat ? (
          <div className="hidden lg:block">
            <EmptyState icon={Message01Icon} title="Pick a conversation" body="Choose one on the left to read and answer it." />
          </div>
        ) : (
          <Card className="space-y-4 p-4 sm:p-5">
            {unreadOpen && <MarkRead ids={selected} />}
            <Link href={data.listHref} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-text hover:underline lg:hidden">
              <Icon icon={ArrowLeft01Icon} size={16} />
              All conversations
            </Link>
            <div className="flex items-center gap-3">
              {open && <Avatar src={open.picture} name={open.who} size={40} />}
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-base font-semibold">{open?.who ?? 'Conversation'}</h2>
                {open && (
                  <p className="flex items-center gap-1.5 text-xs text-muted">
                    <PlatformBadge platform={open.platform} size="sm" />
                    {open.accountName ? `to @${open.accountName.replace(/^@/, '')}` : ''}
                  </p>
                )}
              </div>
              <ArchiveButton ids={selected} archived={open?.archived ?? false} listHref={data.listHref} />
            </div>
            {'error' in chat ? (
              <ErrorNote message={chat.error.message} />
            ) : (
              <>
                {data.moreHref && <Link href={data.moreHref} className={buttonClass('secondary', 'sm', 'w-full')}>Earlier messages</Link>}
                {chat.data.messages.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">No messages yet.</p>
                ) : (
                  <ul className="space-y-2" aria-label="Messages">
                    {chat.data.messages.map((m) => <Bubble key={m.id} m={m} />)}
                  </ul>
                )}
                <MessageComposer ids={selected} />
              </>
            )}
          </Card>
        )}
      </div>
    </div>
  )
}
