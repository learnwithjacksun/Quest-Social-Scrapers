'use client'

import { Add01Icon, Cancel01Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { PlatformBadge } from '@/components/platform-badge'
import { Button } from '@/components/ui/button'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/error-note'
import { inputClass } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Icon } from '@/components/ui/icon'
import { saveAutomation } from '@/lib/automations/actions'
import type { Automation, PickablePost } from '@/lib/automations/data'
import {
  checkAutomation, DELAYS, LIMITS, MATCH_MODES, sendsDm, splitWords, tidy, TRIGGERS, triggerLabel,
  type AutomationInput, type Trigger,
} from '@/lib/automations/rules'
import { platformLabel } from '@/lib/zernio/platforms'

export type FormAccount = { id: string; platform: string; name: string; unusable: boolean }

const chip = 'inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm sm:min-h-9'
const on = 'bg-brand/15 font-semibold text-brand-text dark:bg-strong dark:text-white'

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

const why = (platform: string) =>
  `${platformLabel(platform)} doesn’t let apps send private messages from comments, so this answers the comment publicly instead.`

/** The form behind "New automation" and "Edit": what starts it, who it answers, what it says, and how often. */
export function AutomationForm({
  accounts, posts, postsFailed, automation,
}: {
  accounts: FormAccount[]
  posts: PickablePost[]
  postsFailed: boolean
  automation: Automation | null
}) {
  const router = useRouter()
  const editing = automation !== null
  const firstUsable = accounts.find((a) => !a.unusable)
  const [accountId, setAccountId] = useState(automation?.accountId ?? firstUsable?.id ?? '')
  const platform = automation?.platform ?? accounts.find((a) => a.id === accountId)?.platform ?? ''
  const dm = sendsDm(platform)

  const [name, setName] = useState(automation?.name ?? '')
  const [trigger, setTrigger] = useState<Trigger>(automation?.trigger ?? 'comment')
  const [postId, setPostId] = useState<string | null>(automation?.platformPostId ?? null)
  const [anyComment, setAnyComment] = useState(automation ? automation.keywords.length === 0 && automation.trigger !== 'story_mention' : false)
  const [keywords, setKeywords] = useState(automation?.keywords.join(', ') ?? '')
  const [matchMode, setMatchMode] = useState<AutomationInput['matchMode']>(automation?.matchMode ?? 'contains')
  const [typo, setTypo] = useState(automation?.typoTolerance ?? false)
  const [excludes, setExcludes] = useState(automation?.excludeKeywords.join(', ') ?? '')
  const [dmText, setDmText] = useState(automation?.dmMessage ?? '')
  const [buttons, setButtons] = useState<{ title: string; url: string }[]>(automation?.buttons ?? [])
  const [reply, setReply] = useState(automation?.commentReply ?? '')
  const [delay, setDelay] = useState(automation?.delaySeconds ?? 0)
  const [repeat, setRepeat] = useState<'once' | 'every_comment'>(automation?.repeat ?? 'once')
  const [cooldown, setCooldown] = useState(automation?.cooldownHours ?? 24)
  const [active, setActive] = useState(automation?.active ?? true)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[] | null>(null)

  const postsHere = posts.filter((p) => p.accountId === accountId)
  const stale = postId && !postsHere.some((p) => p.id === postId)
  const postTitle = postsHere.find((p) => p.id === postId)?.label ?? automation?.postTitle ?? null

  const triggerIds = platform === 'instagram' ? TRIGGERS : TRIGGERS.filter((t) => t.id === 'comment')
  const effectiveTrigger: Trigger = triggerIds.some((t) => t.id === trigger) ? trigger : 'comment'
  const needsWords = effectiveTrigger !== 'story_mention'

  function pickAccount(id: string) {
    setAccountId(id)
    setPostId(null)
    setError(null)
  }

  async function submit() {
    if (busy) return
    const input = tidy({
      id: automation?.id ?? null,
      accountId,
      platform,
      name,
      trigger: effectiveTrigger,
      postId,
      postTitle,
      keepTarget: automation?.pendingPost === true,
      anyComment: needsWords && anyComment,
      keywords: needsWords && !anyComment ? splitWords(keywords) : [],
      matchMode,
      typoTolerance: typo,
      excludeKeywords: needsWords ? splitWords(excludes) : [],
      dmMessage: dmText,
      buttons,
      keepDmExtras: automation?.dmExtras === true,
      commentReply: reply,
      delaySeconds: delay,
      repeat,
      cooldownHours: cooldown,
      active,
    })
    const problem = checkAutomation(input)
    if (problem) return setError(problem)
    setError(null)
    setBusy(true)
    try {
      const result = await saveAutomation(input)
      if (!result.ok) return setError(result.error)
      if (result.warnings.length > 0) return setWarnings(result.warnings)
      router.push('/dashboard/automations?done=saved')
    } catch {
      setError('That didn’t go through. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (warnings) {
    return (
      <Card className="space-y-3 p-5">
        <p role="status" className="text-sm font-semibold">Saved, with a note from Zernio.</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          {warnings.map((w) => <li key={w} className="break-words">{w}</li>)}
        </ul>
        <Link href="/dashboard/automations" className={buttonClass('primary', 'md', 'self-start')}>Back to automations</Link>
      </Card>
    )
  }

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); void submit() }} noValidate>
      <Section title="Account" hint={editing ? 'The account can’t be changed. Make a new automation for another one.' : 'Which account’s comments it answers.'}>
        {editing ? (
          <p className="flex items-center gap-2 text-sm">
            <PlatformBadge platform={platform} size="sm" />
            {accounts.find((a) => a.id === accountId)?.name ?? platformLabel(platform)}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Accounts">
            {accounts.map((a) => (
              <button
                key={a.id}
                type="button"
                disabled={a.unusable}
                aria-pressed={a.id === accountId}
                onClick={() => pickAccount(a.id)}
                title={a.unusable ? 'Reconnect this account on the Accounts page first.' : undefined}
                className={`${chip} ${a.id === accountId ? on : 'bg-subtle hover:bg-strong'} disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <PlatformBadge platform={a.platform} size="sm" />
                <span className="max-w-40 truncate">{a.name}</span>
              </button>
            ))}
          </div>
        )}
        {platform && (
          <p className="text-xs text-muted">
            {dm ? `${platformLabel(platform)}: sends the commenter a private message, and can also reply publicly.` : why(platform)}
          </p>
        )}
      </Section>

      <Section title="Name" hint="Only you see it.">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name} placeholder="e.g. Send the price list" aria-label="Name" className={inputClass} />
      </Section>

      {platform === 'instagram' && (
        <Section title="Starts when">
          {editing ? (
            <p className="text-sm">{triggerLabel(effectiveTrigger)}</p>
          ) : (
            <div role="radiogroup" aria-label="Starts when" className="flex flex-wrap gap-2">
              {triggerIds.map((t) => (
                <label key={t.id} className={`${chip} cursor-pointer ${effectiveTrigger === t.id ? on : 'bg-subtle hover:bg-strong'}`}>
                  <input type="radio" name="trigger" className="sr-only" checked={effectiveTrigger === t.id} onChange={() => { setTrigger(t.id); setPostId(null) }} />
                  {t.label}
                </label>
              ))}
            </div>
          )}
        </Section>
      )}

      {effectiveTrigger === 'comment' && (
        <Section title="On which posts">
          {automation?.pendingPost ? (
            <p className="text-sm text-muted">It is tied to a post that hasn’t gone out yet. That can be changed in Zernio; Rello leaves it as it is.</p>
          ) : (
            <>
              <div role="radiogroup" aria-label="On which posts" className="flex flex-wrap gap-2">
                <label className={`${chip} cursor-pointer ${postId === null ? on : 'bg-subtle hover:bg-strong'}`}>
                  <input type="radio" name="target" className="sr-only" checked={postId === null} onChange={() => setPostId(null)} />
                  Any post
                </label>
                <label className={`${chip} cursor-pointer ${postId !== null ? on : 'bg-subtle hover:bg-strong'}`}>
                  <input
                    type="radio"
                    name="target"
                    className="sr-only"
                    checked={postId !== null}
                    onChange={() => setPostId(postsHere[0]?.id ?? automation?.platformPostId ?? '')}
                    disabled={postsHere.length === 0 && !automation?.platformPostId}
                  />
                  One post
                </label>
              </div>
              {postId !== null && (
                <Select value={postId} onChange={(e) => setPostId(e.target.value)} aria-label="Post" className="sm:w-auto!">
                  {stale && <option value={postId}>{automation?.postTitle ?? 'The current post'}</option>}
                  {postsHere.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </Select>
              )}
              {postsFailed && <p className="text-xs text-muted">Rello couldn’t list your posts just now, so only “Any post” is offered.</p>}
              {!postsFailed && postsHere.length === 0 && postId === null && <p className="text-xs text-muted">No recent posts found for this account.</p>}
            </>
          )}
        </Section>
      )}

      {needsWords && (
        <Section title="Keywords" hint="It only answers comments that match. Separate them with commas.">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={anyComment} onChange={(e) => setAnyComment(e.target.checked)} />
            Answer every comment, whatever it says
          </label>
          {!anyComment && (
            <>
              <input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="price, link, info" aria-label="Keywords" className={inputClass} />
              <label className="block space-y-1 text-sm font-semibold">
                A comment matches when it
                <Select value={matchMode} onChange={(e) => setMatchMode(e.target.value as typeof matchMode)} className="sm:w-auto!">
                  {MATCH_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </Select>
                <span className="block text-xs font-normal text-muted">{MATCH_MODES.find((m) => m.id === matchMode)?.hint}</span>
              </label>
              {matchMode === 'word' && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={typo} onChange={(e) => setTypo(e.target.checked)} />
                  Also match close misspellings
                </label>
              )}
            </>
          )}
          <label className="block space-y-1 text-sm font-semibold">
            Never answer comments with (optional)
            <input value={excludes} onChange={(e) => setExcludes(e.target.value)} placeholder="spam, giveaway" className={inputClass} />
          </label>
        </Section>
      )}

      {dm ? (
        <Section title="Private message" hint="What the commenter receives.">
          <textarea value={dmText} onChange={(e) => setDmText(e.target.value)} rows={4} maxLength={LIMITS.dm} aria-label="Private message" placeholder="Thanks for your comment! Here is the link:" className={`${inputClass} resize-y py-2.5`} />
          <p className="text-right text-xs text-muted">{dmText.length}/{LIMITS.dm}</p>
          {automation?.dmExtras ? (
            <p className="text-xs text-muted">This message also has buttons or a card made in Zernio. Rello keeps them as they are.</p>
          ) : (
            <div className="space-y-2">
              {buttons.map((b, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <input value={b.title} onChange={(e) => setButtons((list) => list.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} maxLength={LIMITS.buttonTitle} placeholder="Button label" aria-label={`Button ${i + 1} label`} className={`${inputClass} min-w-0 flex-1 sm:max-w-48`} />
                  <input value={b.url} onChange={(e) => setButtons((list) => list.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} inputMode="url" placeholder="https://…" aria-label={`Button ${i + 1} link`} className={`${inputClass} min-w-0 flex-[2]`} />
                  <Button variant="ghost" size="sm" aria-label={`Remove button ${i + 1}`} onClick={() => setButtons((list) => list.filter((_, j) => j !== i))}>
                    <Icon icon={Cancel01Icon} size={16} />
                  </Button>
                </div>
              ))}
              {buttons.length < LIMITS.buttons && (
                <Button variant="secondary" size="sm" onClick={() => setButtons((list) => [...list, { title: '', url: '' }])}>
                  <Icon icon={Add01Icon} size={16} />
                  Add a link button
                </Button>
              )}
            </div>
          )}
        </Section>
      ) : null}

      <Section title={dm ? 'Public reply (optional)' : 'Public reply'} hint={dm ? 'Also answer under the comment, for everyone to see.' : why(platform || 'tiktok')}>
        <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} maxLength={LIMITS.reply} aria-label="Public reply" placeholder={dm ? 'Sent you a message! 📩' : 'Thanks! Here is more:'} className={`${inputClass} resize-y py-2.5`} />
      </Section>

      {dm && (
        <Section title="Timing">
          <Select value={delay} onChange={(e) => setDelay(Number(e.target.value))} aria-label="When the message goes out" className="sm:w-auto!">
            {DELAYS.map((d) => <option key={d.seconds} value={d.seconds}>{d.label}</option>)}
          </Select>
        </Section>
      )}

      <Section title="How often">
        <div role="radiogroup" aria-label="How often" className="flex flex-wrap gap-2">
          <label className={`${chip} cursor-pointer ${repeat === 'once' ? on : 'bg-subtle hover:bg-strong'}`}>
            <input type="radio" name="repeat" className="sr-only" checked={repeat === 'once'} onChange={() => setRepeat('once')} />
            Once per person
          </label>
          <label className={`${chip} cursor-pointer ${repeat === 'every_comment' ? on : 'bg-subtle hover:bg-strong'}`}>
            <input type="radio" name="repeat" className="sr-only" checked={repeat === 'every_comment'} onChange={() => setRepeat('every_comment')} />
            Every time they comment
          </label>
        </div>
        {repeat === 'every_comment' && (
          <label className="flex flex-wrap items-center gap-2 text-sm">
            but wait
            <input type="number" min={1} max={LIMITS.cooldownMax} value={cooldown} onChange={(e) => setCooldown(Number(e.target.value))} aria-label="Hours to wait" className={`${inputClass} w-24!`} />
            hours between answers to the same person
          </label>
        )}
      </Section>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        {editing ? 'Active' : 'Turn it on now'}
        <span className="text-xs text-muted">It only answers comments made after it is on.</span>
      </label>

      {error && <ErrorNote message={error} />}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" busy={busy} disabled={accounts.length === 0 || !accountId}>
          {editing ? 'Save changes' : 'Create automation'}
        </Button>
        <Link href="/dashboard/automations" className={buttonClass('ghost', 'lg')}>Cancel</Link>
      </div>
    </form>
  )
}
