'use client'

import { Tick02Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { useMemo, useRef, useState } from 'react'
import { entryFromUrl, MediaPicker, type MediaEntry } from '@/components/compose/media-picker'
import { LocalTime } from '@/components/overview/local-time'
import { PlatformBadge } from '@/components/platform-badge'
import { RemoteImg } from '@/components/explore/remote-img'
import { Button } from '@/components/ui/button'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/error-note'
import { inputClass } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Icon } from '@/components/ui/icon'
import type { ComposeData } from '@/lib/publish/compose-data'
import { platformInfo } from '@/lib/zernio/platforms'

type Mode = 'now' | 'schedule' | 'queue' | 'draft'
type Sent = { status: 'published' | 'scheduled' | 'queued' | 'draft' | 'processing'; scheduledFor?: string; warnings: string[]; postId: string | null }

const PRIVACY = [
  ['PUBLIC_TO_EVERYONE', 'Everyone'],
  ['MUTUAL_FOLLOW_FRIENDS', 'Friends'],
  ['FOLLOWER_OF_CREATOR', 'Followers'],
  ['SELF_ONLY', 'Only me'],
] as const

const pad = (n: number) => String(n).padStart(2, '0')
/** "2026-12-18T09:30", in the browser's own timezone, for <input type="datetime-local"> */
const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

const MODE_LABEL: Record<Mode, string> = { now: 'Publish now', schedule: 'Schedule', queue: 'Add to queue', draft: 'Save draft' }
const DONE: Record<Sent['status'], string> = {
  published: 'Published.',
  scheduled: 'Scheduled.',
  queued: 'Added to your queue.',
  draft: 'Saved as a draft.',
  processing: 'Sent to Zernio. It is being published.',
}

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

/** At least a minute from now. The clock is read here, not in the component, so rendering stays pure. */
const isLater = (date: Date) => date.getTime() >= Date.now() + 60_000

export function ComposeForm({ data, initialDate }: { data: ComposeData; initialDate?: string }) {
  const { accounts, editing, source, bestTimes, nextSlot } = data
  const usable = useMemo(() => accounts.filter((a) => !a.needsReconnect && !a.disabled), [accounts])

  const [picked, setPicked] = useState<string[]>(data.preselect)
  const [caption, setCaption] = useState(editing?.caption ?? '')
  const [custom, setCustom] = useState<Record<string, string>>(editing?.custom ?? {})
  const [perAccount, setPerAccount] = useState(Object.keys(editing?.custom ?? {}).length > 0)
  const [media, setMedia] = useState<MediaEntry[]>(() => (editing?.media ?? []).map(entryFromUrl))
  const [sourceItem, setSourceItem] = useState<number | null>(source && 'media' in source ? (source.media.items.find((i) => i.kind !== 'audio')?.index ?? null) : null)
  const [rights, setRights] = useState(false)

  const startDate = initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? new Date(`${initialDate}T09:00`) : null
  const [mode, setMode] = useState<Mode>(() => (editing ? (editing.status === 'draft' ? 'draft' : editing.status === 'scheduled' ? 'schedule' : 'now') : startDate && isLater(startDate) ? 'schedule' : 'now'))
  const [when, setWhen] = useState(() => {
    if (editing?.scheduledFor) return toLocalInput(new Date(editing.scheduledFor))
    if (startDate && isLater(startDate)) return toLocalInput(startDate)
    return ''
  })

  const [tiktok, setTiktok] = useState({ privacyLevel: '', allowComment: true, allowDuet: true, allowStitch: true, consent: false })
  const [youtube, setYoutube] = useState<{ title: string; visibility: 'public' | 'unlisted' | 'private'; madeForKids: boolean | null }>({ title: '', visibility: 'public', madeForKids: null })

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [sent, setSent] = useState<Sent>()
  const key = useRef(crypto.randomUUID())
  const sending = useRef(false)

  const chosen = accounts.filter((a) => picked.includes(a.id))
  const hasTikTok = chosen.some((a) => a.platform === 'tiktok')
  const hasYouTube = chosen.some((a) => a.platform === 'youtube')
  const sourceReady = source && 'media' in source && sourceItem !== null
  const hasMedia = media.length > 0 || !!sourceReady
  const uploading = media.some((m) => !m.url && !m.error)
  const failedUpload = media.some((m) => m.error)

  const toggle = (id: string) => setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  async function submit() {
    if (sending.current) return
    setError(undefined)
    if (!picked.length) return setError('Pick at least one account.')
    if (uploading) return setError('Wait for your files to finish uploading.')
    if (failedUpload) return setError('Remove the files that didn’t upload, or add them again.')
    if (!caption.trim() && !hasMedia) return setError('Write something, or add a picture or video.')
    for (const a of chosen) {
      const info = platformInfo(a.platform)
      const text = (custom[a.id]?.trim() ? custom[a.id]! : caption).trim()
      if (info?.needsMedia && !hasMedia) return setError(`${info.label} needs a picture or video.`)
      if (info && text.length > info.limit) return setError(`${info.label} allows ${info.limit.toLocaleString('en')} characters; this is ${text.length.toLocaleString('en')}.`)
    }
    if (sourceReady && !rights) return setError('Confirm that you own this content or have permission to repost it.')
    if (hasTikTok && !tiktok.privacyLevel) return setError('Choose who can see the TikTok post.')
    if (hasTikTok && !tiktok.consent) return setError('Confirm TikTok’s posting terms to post to TikTok.')
    if (hasYouTube && !youtube.title.trim()) return setError('Add a title for YouTube.')
    if (hasYouTube && youtube.madeForKids === null) return setError('Say whether the YouTube video is made for kids.')
    let at: string | undefined
    if (mode === 'schedule') {
      const date = new Date(when)
      if (!when || Number.isNaN(date.getTime())) return setError('Pick a date and time.')
      if (!isLater(date)) return setError('Pick a time at least a minute from now.')
      at = date.toISOString()
    }

    sending.current = true
    setBusy(true)
    try {
      const res = await fetch('/api/publish/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caption,
          accountIds: picked,
          custom: Object.fromEntries(Object.entries(custom).filter(([id, text]) => picked.includes(id) && text.trim())),
          media: media.flatMap((m) => (m.url ? [{ url: m.url, type: m.type }] : [])),
          ...(sourceReady && source && 'media' in source ? { source: { url: source.url, item: sourceItem, rightsConfirmed: rights } } : {}),
          when: mode === 'schedule' ? { mode, at, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } : { mode },
          ...(hasTikTok ? { tiktok } : {}),
          ...(hasYouTube ? { youtube: { ...youtube, title: youtube.title.trim(), madeForKids: youtube.madeForKids === true } } : {}),
          idempotencyKey: key.current,
          ...(editing ? { editId: editing.id } : {}),
        }),
      })
      const reply = (await res.json().catch(() => null)) as ({ ok: true } & Sent) | { ok: false; error: string } | null
      if (reply?.ok) {
        setSent(reply)
        key.current = crypto.randomUUID()
      } else setError(reply?.error ?? 'That didn’t work. Try again in a minute.')
    } catch {
      setError('Rello couldn’t be reached. Check your connection and try again.')
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <Card className="space-y-3 p-5" role="status">
        <p className="flex items-center gap-2 text-base font-semibold">
          <Icon icon={Tick02Icon} className="text-brand-text" />
          {DONE[sent.status]}
        </p>
        {sent.status === 'scheduled' && sent.scheduledFor && (
          <p className="text-sm text-muted">
            It goes out <LocalTime iso={sent.scheduledFor} />.
          </p>
        )}
        {sent.warnings.map((w) => (
          <p key={w} className="text-sm text-amber-700 dark:text-amber-300">{w}</p>
        ))}
        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard/posts" className={buttonClass('primary', 'md')}>See your posts</Link>
          <Link href="/dashboard/calendar" className={buttonClass('secondary', 'md')}>Calendar</Link>
          {!editing && (
            <Button variant="ghost" onClick={() => { setSent(undefined); setCaption(''); setMedia([]); setCustom({}); setRights(false) }}>
              Write another
            </Button>
          )}
        </div>
      </Card>
    )
  }

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); void submit() }} noValidate>
      {editing && <p className="rounded-md bg-brand-soft p-3 text-sm text-brand-text">You are changing a {editing.status} post.</p>}

      <Section title="Post to">
        {usable.length === 0 ? (
          <p className="text-sm text-muted">None of your accounts can take a post right now. Reconnect one on the Accounts page.</p>
        ) : (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Accounts">
            {accounts.map((a) => {
              const off = a.needsReconnect || a.disabled
              const isOn = picked.includes(a.id)
              return (
                <button
                  key={a.id}
                  type="button"
                  disabled={off}
                  aria-pressed={isOn}
                  onClick={() => toggle(a.id)}
                  title={off ? 'Reconnect this account on the Accounts page first.' : undefined}
                  className={`${chip} ${isOn ? on : 'bg-subtle hover:bg-strong'} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <PlatformBadge platform={a.platform} size="sm" />
                  <span className="max-w-40 truncate">{a.name}</span>
                </button>
              )
            })}
          </div>
        )}
      </Section>

      <Section title="Message">
        <textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          rows={6}
          aria-label="Message"
          placeholder="What do you want to say?"
          className={`${inputClass} py-2`}
        />
        {chosen.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {chosen.map((a) => {
              const info = platformInfo(a.platform)
              const text = (custom[a.id]?.trim() ? custom[a.id]! : caption).trim()
              if (!info) return null
              const over = text.length > info.limit
              return (
                <li key={a.id} className={over ? 'font-semibold text-red-700 dark:text-red-300' : 'text-muted'}>
                  {info.label} {text.length.toLocaleString('en')}/{info.limit.toLocaleString('en')}
                </li>
              )
            })}
          </ul>
        )}
        {chosen.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={perAccount} onChange={(e) => setPerAccount(e.target.checked)} />
            Write a different message for some accounts
          </label>
        )}
        {perAccount && chosen.length > 1 && (
          <div className="space-y-2">
            {chosen.map((a) => (
              <label key={a.id} className="block space-y-1 text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <PlatformBadge platform={a.platform} size="sm" />
                  {a.name} <span className="font-normal text-muted">(empty = the message above)</span>
                </span>
                <textarea value={custom[a.id] ?? ''} onChange={(e) => setCustom((c) => ({ ...c, [a.id]: e.target.value }))} rows={3} className={`${inputClass} py-2 font-normal`} />
              </label>
            ))}
          </div>
        )}
      </Section>

      <Section title="Pictures and videos" hint={chosen.some((a) => platformInfo(a.platform)?.needsMedia) ? 'The accounts you picked need at least one.' : undefined}>
        {source && 'error' in source && <ErrorNote message={`That post’s files couldn’t be loaded: ${source.error}`} />}
        {source && 'media' in source && (
          <div className="space-y-2 rounded-md bg-subtle/60 p-3">
            <p className="text-sm font-semibold">From a downloaded post</p>
            <div className="flex flex-wrap gap-2">
              {source.media.items.filter((i) => i.kind !== 'audio').map((i) => (
                <button
                  key={i.index}
                  type="button"
                  aria-pressed={sourceItem === i.index}
                  onClick={() => setSourceItem(sourceItem === i.index ? null : i.index)}
                  className={`relative h-20 w-20 overflow-hidden rounded-md ${sourceItem === i.index ? 'ring-2 ring-brand' : 'opacity-70 hover:opacity-100'}`}
                  aria-label={`${i.kind === 'image' ? 'Image' : 'Video'} ${i.index + 1}${sourceItem === i.index ? ' (used)' : ''}`}
                >
                  <RemoteImg src={i.thumbnail ?? source.media.post.thumbnail} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
            {sourceReady && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-1" />
                <span>I own this content or have permission to repost it.</span>
              </label>
            )}
          </div>
        )}
        <MediaPicker entries={media} setEntries={setMedia} max={10 - (sourceReady ? 1 : 0)} />
      </Section>

      {hasTikTok && (
        <Section title="TikTok" hint="TikTok asks for these on every post.">
          <div className="space-y-3 rounded-md bg-subtle/60 p-3">
            <label className="block space-y-1 text-sm font-semibold">
              Who can see it
              <Select value={tiktok.privacyLevel} onChange={(e) => setTiktok((t) => ({ ...t, privacyLevel: e.target.value }))} selectClassName="font-normal">
                <option value="">Choose…</option>
                {PRIVACY.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </Select>
            </label>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {([['allowComment', 'Allow comments'], ['allowDuet', 'Allow duets'], ['allowStitch', 'Allow stitches']] as const).map(([k, label]) => (
                <label key={k} className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={tiktok[k]} onChange={(e) => setTiktok((t) => ({ ...t, [k]: e.target.checked }))} />
                  {label}
                </label>
              ))}
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={tiktok.consent} onChange={(e) => setTiktok((t) => ({ ...t, consent: e.target.checked }))} className="mt-1" />
              <span>I’ve checked the post and agree to TikTok’s posting terms.</span>
            </label>
          </div>
        </Section>
      )}

      {hasYouTube && (
        <Section title="YouTube">
          <div className="space-y-3 rounded-md bg-subtle/60 p-3">
            <label className="block space-y-1 text-sm font-semibold">
              Title
              <input value={youtube.title} maxLength={100} onChange={(e) => setYoutube((y) => ({ ...y, title: e.target.value }))} className={`${inputClass} font-normal`} />
            </label>
            <label className="block space-y-1 text-sm font-semibold">
              Who can see it
              <Select value={youtube.visibility} onChange={(e) => setYoutube((y) => ({ ...y, visibility: e.target.value as typeof y.visibility }))} selectClassName="font-normal">
                <option value="public">Everyone</option>
                <option value="unlisted">Anyone with the link</option>
                <option value="private">Only me</option>
              </Select>
            </label>
            <fieldset className="space-y-1 text-sm">
              <legend className="font-semibold">Is it made for kids?</legend>
              {([[true, 'Yes, made for kids'], [false, 'No']] as const).map(([value, label]) => (
                <label key={label} className="mr-4 inline-flex items-center gap-2">
                  <input type="radio" name="kids" checked={youtube.madeForKids === value} onChange={() => setYoutube((y) => ({ ...y, madeForKids: value }))} />
                  {label}
                </label>
              ))}
            </fieldset>
          </div>
        </Section>
      )}

      <Section title="When">
        <div role="radiogroup" aria-label="When" className="flex flex-wrap gap-2">
          {(['now', 'schedule', ...(editing ? [] : (['queue'] as const)), 'draft'] as Mode[]).map((m) => (
            <label key={m} className={`${chip} cursor-pointer ${mode === m ? on : 'bg-subtle hover:bg-strong'}`}>
              <input type="radio" name="when" className="sr-only" checked={mode === m} onChange={() => setMode(m)} />
              {MODE_LABEL[m]}
            </label>
          ))}
        </div>
        {mode === 'schedule' && (
          <div className="space-y-2">
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={`${inputClass} sm:w-auto!`} aria-label="Date and time" />
            {bestTimes && bestTimes.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                Best times for your audience:
                {bestTimes.map((iso) => (
                  <button key={iso} type="button" onClick={() => setWhen(toLocalInput(new Date(iso)))} className="inline-flex min-h-11 items-center rounded-md bg-subtle px-2 text-ink hover:bg-strong sm:min-h-8">
                    <LocalTime iso={iso} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {mode === 'queue' && (
          <p className="text-sm text-muted">
            {nextSlot ? (
              <>Goes out in your next free slot: <LocalTime iso={nextSlot} />.</>
            ) : (
              <>You have no queue times yet. <Link href="/dashboard/calendar" className="font-semibold text-brand-text hover:underline">Set them up on the Calendar</Link>, then come back.</>
            )}
          </p>
        )}
      </Section>

      {error && <ErrorNote message={error} />}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" busy={busy} disabled={uploading || (mode === 'queue' && !nextSlot)}>
          {editing ? 'Save changes' : MODE_LABEL[mode]}
        </Button>
        <Link href="/dashboard/posts" className={buttonClass('ghost', 'lg')}>Cancel</Link>
      </div>
      {busy && <p className="text-xs text-muted">This can take a minute when a large file is involved.</p>}
    </form>
  )
}
