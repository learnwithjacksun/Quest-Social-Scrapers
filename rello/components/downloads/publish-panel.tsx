'use client'

import { Tick02Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { PlatformBadge } from '@/components/platform-badge'
import { Button } from '@/components/ui/button'
import { buttonClass } from '@/components/ui/button-styles'
import { ErrorNote } from '@/components/ui/error-note'
import { inputClass } from '@/components/ui/field'
import { Icon } from '@/components/ui/icon'
import { composeHref } from '@/lib/explore/params'

export type PublishAccount = { id: string; platform: string; name: string; handle?: string }

type Done = { status: 'published' | 'scheduled' | 'processing'; scheduledFor?: string; warnings: string[] }

/**
 * Post one downloaded file straight to the person's own connected accounts: pick accounts, write a caption, now or
 * later, and confirm the content is theirs to post. Rello downloads the file from the scraper, hands it to Zernio and
 * creates the post, in one request (/api/publish/from-download), which checks the confirmation again on the server.
 * TikTok has its own required settings, so it goes through Compose.
 */
export function PublishPanel({
  url, item, quality, accounts, defaultCaption, source,
}: {
  url: string
  item: number
  quality: string
  accounts: PublishAccount[]
  defaultCaption: string
  /** the post's own link, for "Open in Compose" */
  source: string
}) {
  const quick = accounts.filter((a) => a.platform !== 'tiktok')
  const [picked, setPicked] = useState<string[]>(quick.length === 1 ? [quick[0]!.id] : [])
  const [caption, setCaption] = useState(defaultCaption)
  const [later, setLater] = useState(false)
  const [when, setWhen] = useState('')
  const [rights, setRights] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState<Done>()
  const sending = useRef(false)

  const toggle = (id: string) => setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  async function submit() {
    if (sending.current) return
    setError(undefined)
    if (!picked.length) return setError('Pick at least one account.')
    if (!rights) return setError('Confirm that you own this content or have permission to repost it.')
    let scheduledFor: string | undefined
    if (later) {
      const at = new Date(when)
      if (!when || Number.isNaN(at.getTime())) return setError('Pick a date and time.')
      if (at.getTime() < Date.now() + 60_000) return setError('Pick a time at least a minute from now.')
      scheduledFor = at.toISOString()
    }
    sending.current = true
    setBusy(true)
    try {
      const res = await fetch('/api/publish/from-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url, item, quality, accountIds: picked, caption, scheduledFor,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          rightsConfirmed: rights,
          idempotencyKey: crypto.randomUUID(),
        }),
      })
      const data = (await res.json().catch(() => null)) as ({ ok: true } & Done) | { ok: false; error: string } | null
      if (data?.ok) setDone(data)
      else setError(data?.error ?? 'That didn’t work. Try again in a minute.')
    } catch {
      setError('Rello couldn’t be reached. Check your connection and try again.')
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="flex items-start gap-3 rounded-md bg-brand-soft p-3 text-sm text-brand-text" role="status">
        <Icon icon={Tick02Icon} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold">{done.status === 'scheduled' ? 'Scheduled.' : done.status === 'published' ? 'Published.' : 'Sent to Zernio. It is being published.'}</p>
          {done.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
          <Link href="/dashboard/posts" className="font-semibold underline">
            See your posts
          </Link>
        </div>
      </div>
    )
  }

  return (
    <form
      className="space-y-4 rounded-md bg-subtle/60 p-3 sm:p-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold">Post to</legend>
        <div className="flex flex-wrap gap-2">
          {accounts.map((a) => {
            const disabled = a.platform === 'tiktok'
            const on = picked.includes(a.id)
            return (
              <label
                key={a.id}
                title={disabled ? 'TikTok needs its own settings: use Open in Compose.' : undefined}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm sm:min-h-9 ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'} ${on ? 'bg-brand/15 font-semibold text-brand-text dark:bg-strong dark:text-white' : 'bg-surface'}`}
              >
                <input type="checkbox" className="sr-only" checked={on} disabled={disabled} onChange={() => toggle(a.id)} />
                <PlatformBadge platform={a.platform} size="sm" />
                <span className="max-w-40 truncate">{a.name}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <label className="block space-y-1 text-sm font-semibold">
        Caption
        <textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          rows={3}
          maxLength={5000}
          className={`${inputClass} py-2 font-normal`}
          placeholder="Write something to go with it"
        />
      </label>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="inline-flex items-center gap-2">
          <input type="radio" name="when" checked={!later} onChange={() => setLater(false)} />
          Publish now
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="radio" name="when" checked={later} onChange={() => setLater(true)} />
          Schedule
        </label>
        {later && <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={`${inputClass} w-auto!`} aria-label="Date and time" />}
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-1" />
        <span>I own this content or have permission to repost it.</span>
      </label>

      {error && <ErrorNote message={error} />}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy}>
          {later ? 'Schedule post' : 'Publish now'}
        </Button>
        <Link href={composeHref(source)} className={buttonClass('secondary', 'md')}>
          Open in Compose
        </Link>
      </div>
      {busy && <p className="text-xs text-muted">Sending the file to Zernio. A long video can take a minute.</p>}
    </form>
  )
}
