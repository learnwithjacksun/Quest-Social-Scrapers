import 'server-only'
import { listCommentPosts } from '@/lib/inbox/data'
import { safeHref } from '@/lib/safe'
import type { Zernio } from '@/lib/zernio/api'
import { listConnectedAccounts } from '@/lib/zernio/accounts'
import { supportsAutomations, type MatchMode, type Trigger } from './rules'

/**
 * Zernio's comment-to-DM automations, reduced to what the Automations pages show and edit. Anything missing or odd
 * is dropped or defaulted, never thrown on, and all text stays plain text.
 */

const str = (v: unknown, max = 2000): string | null => (typeof v === 'string' && v.trim() ? v.slice(0, max) : null)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const words = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap((w) => (typeof w === 'string' && w.trim() ? [w.trim().slice(0, 60)] : [])).slice(0, 50) : [])
const time = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)

export type AutomationStats = { triggered: number; dmsSent: number; dmsFailed: number; uniqueContacts: number; linkClicks: number }

export type Automation = {
  id: string
  name: string
  platform: string
  accountId: string
  trigger: Trigger
  /** the platform's id of the post it is tied to; null = any post */
  platformPostId: string | null
  postTitle: string | null
  /** tied to a Zernio post that hasn't gone out yet (that can only be set in Zernio) */
  pendingPost: boolean
  keywords: string[]
  excludeKeywords: string[]
  matchMode: MatchMode
  typoTolerance: boolean
  dmMessage: string | null
  buttons: { title: string; url: string }[]
  /** it has DM buttons of another kind, a product card, quick replies or media: made in Zernio, kept as they are */
  dmExtras: boolean
  commentReply: string | null
  delaySeconds: number
  repeat: 'once' | 'every_comment'
  cooldownHours: number
  active: boolean
  stats: AutomationStats
  createdAt: string | null
}

const TRIGGER_IDS: readonly string[] = ['comment', 'live_comment', 'story_reply', 'story_mention']
const MODES: readonly string[] = ['exact', 'contains', 'word']

export function toAutomation(raw: unknown): Automation | null {
  const a = rec(raw)
  const id = str(a.id, 100)
  const platform = str(a.platform, 30)
  const accountId = str(a.accountId, 100)
  if (!id || !platform || !accountId || !supportsAutomations(platform)) return null
  const buttons = Array.isArray(a.buttons) ? a.buttons.map(rec) : []
  const urlButtons = buttons.flatMap((b) => {
    const title = str(b.title, 40)
    const url = safeHref(b.url)
    return b.type === 'url' && title && url?.startsWith('https://') ? [{ title, url }] : []
  })
  const stats = rec(a.stats)
  const repeat = rec(a.repeatPolicy)
  const extras = urlButtons.length !== buttons.length || (a.template != null && typeof a.template === 'object') || (Array.isArray(a.quickReplies) && a.quickReplies.length > 0) || a.dmMedia != null
  return {
    id,
    name: str(a.name, 120) ?? 'Untitled',
    platform,
    accountId,
    trigger: (TRIGGER_IDS.includes(a.trigger as string) ? a.trigger : 'comment') as Trigger,
    platformPostId: str(a.platformPostId, 300),
    postTitle: str(a.postTitle, 200),
    pendingPost: !str(a.platformPostId, 300) && !!str(a.postId, 100),
    keywords: words(a.keywords),
    excludeKeywords: words(a.excludeKeywords),
    matchMode: (MODES.includes(a.matchMode as string) ? a.matchMode : 'contains') as MatchMode,
    typoTolerance: a.typoTolerance === true,
    dmMessage: str(a.dmMessage, 1000),
    buttons: urlButtons,
    dmExtras: extras,
    commentReply: str(a.commentReply, 500),
    delaySeconds: Math.max(0, Math.min(86_400, num(a.dmDelaySeconds))),
    repeat: repeat.mode === 'every_comment' ? 'every_comment' : 'once',
    cooldownHours: Math.max(1, Math.min(720, Math.round(num(repeat.cooldownHours)) || 24)),
    active: a.isActive !== false,
    stats: {
      triggered: num(stats.triggered),
      dmsSent: num(stats.dmsSent),
      dmsFailed: num(stats.dmsFailed),
      uniqueContacts: num(stats.uniqueContacts),
      linkClicks: num(stats.linkClicks),
    },
    createdAt: time(a.createdAt),
  }
}

export async function listAutomations(zernio: Zernio): Promise<Automation[]> {
  const res = (await zernio.commentautomations.listCommentAutomations({})).data as { automations?: unknown[] } | undefined
  return (res?.automations ?? []).flatMap((raw) => {
    const a = toAutomation(raw)
    return a ? [a] : []
  })
}

export async function loadAutomation(zernio: Zernio, id: string): Promise<Automation | null> {
  const res = (await zernio.commentautomations.getCommentAutomation({ path: { automationId: id } })).data as { automation?: unknown } | undefined
  return toAutomation(res?.automation)
}

export type AutomationLog = { id: string; who: string; comment: string | null; status: 'pending' | 'sent' | 'failed' | 'skipped' | 'gated'; error: string | null; at: string | null }
export type AutomationLogs = { logs: AutomationLog[]; hasMore: boolean; contentNotRetained: boolean }
const LOG_STATUSES: readonly string[] = ['pending', 'sent', 'failed', 'skipped', 'gated']
export const LOG_PAGE = 20

export async function loadLogs(zernio: Zernio, id: string, skip = 0): Promise<AutomationLogs> {
  const res = (
    await zernio.commentautomations.listCommentAutomationLogs({ path: { automationId: id }, query: { limit: LOG_PAGE, skip } })
  ).data as { logs?: unknown[]; pagination?: { hasMore?: boolean }; contentNotRetained?: boolean } | undefined
  const logs = (res?.logs ?? []).flatMap((raw, index): AutomationLog[] => {
    const l = rec(raw)
    const status = LOG_STATUSES.includes(l.status as string) ? (l.status as AutomationLog['status']) : null
    if (!status) return []
    return [
      {
        id: str(l.id, 100) ?? `log-${skip + index}`,
        who: str(l.commenterName, 100) ?? str(l.commenterUsername, 100) ?? 'Someone',
        comment: str(l.commentText, 300),
        status,
        error: str(l.error, 300) ?? str(l.commentReplyError, 300),
        at: time(l.createdAt) ?? time(l.processedAt),
      },
    ]
  })
  return { logs, hasMore: res?.pagination?.hasMore === true, contentNotRetained: res?.contentNotRetained === true }
}

/** A post the person can tie an automation to (the platform's own id, which is what Zernio matches comments against). */
export type PickablePost = { id: string; accountId: string; platform: string; label: string }

/** Their latest posts across accounts, for the "one post" picker. Fails soft: the picker then offers "any post" only. */
export async function recentPostsToPick(zernio: Zernio): Promise<PickablePost[]> {
  const { posts } = await listCommentPosts(zernio, { limit: 50, minComments: 0 })
  return posts.filter((p) => supportsAutomations(p.platform)).map((p) => ({ id: p.id, accountId: p.accountId, platform: p.platform, label: (p.text ?? 'Post without text').replace(/\s+/g, ' ').slice(0, 70) }))
}

/** What the New and Edit forms need: the accounts that can run automations, and their latest posts (soft: may be empty). */
export type FormContext = {
  accounts: { id: string; platform: string; name: string; unusable: boolean }[]
  /** connected accounts of platforms that can't run automations (X, Pinterest...), for the explanation */
  unsupported: number
  posts: PickablePost[]
  postsFailed: boolean
}

export async function loadFormContext(zernio: Zernio): Promise<FormContext> {
  const { accounts } = await listConnectedAccounts(zernio)
  const supported = accounts.filter((a) => supportsAutomations(a.platform))
  let posts: PickablePost[] = []
  let postsFailed = false
  try {
    posts = await recentPostsToPick(zernio)
  } catch {
    postsFailed = true
  }
  return {
    accounts: supported.map((a) => ({ id: a.id, platform: a.platform, name: a.name, unusable: a.needsReconnect || a.disabled })),
    unsupported: accounts.length - supported.length,
    posts,
    postsFailed,
  }
}
