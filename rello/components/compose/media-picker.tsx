'use client'

import { Cancel01Icon, ImageAdd02Icon, Video01Icon } from '@hugeicons/core-free-icons'
import { useEffect, useRef } from 'react'
import { uploadFile } from '@/components/compose/upload'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { MEDIA_ACCEPT } from '@/lib/publish/media-types'

/** A file in the post: being sent to Zernio, sent, or refused (with why). */
export type MediaEntry = {
  key: string
  name: string
  type: 'image' | 'video'
  /** what to show: a local preview while it uploads, the public address after */
  preview: string | null
  /** set once it is in Zernio's storage */
  url: string | null
  progress: number
  error: string | null
}

let counter = 0
const newKey = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`

export const entryFromUrl = (m: { type: 'image' | 'video'; url: string }): MediaEntry => ({
  key: newKey(), name: m.url.split('/').pop()?.split('?')[0] ?? 'file', type: m.type, preview: m.type === 'image' ? m.url : null, url: m.url, progress: 1, error: null,
})

/** Add pictures and videos: each starts uploading as soon as it is chosen. `entries` is owned by the form. */
export function MediaPicker({
  entries, setEntries, max = 10,
}: {
  entries: MediaEntry[]
  setEntries: React.Dispatch<React.SetStateAction<MediaEntry[]>>
  max?: number
}) {
  const input = useRef<HTMLInputElement>(null)
  const previews = useRef(new Set<string>())

  // object URLs hold the file in memory until they are revoked
  useEffect(() => {
    const held = previews.current
    return () => {
      held.forEach((u) => URL.revokeObjectURL(u))
      held.clear()
    }
  }, [])

  const patch = (key: string, change: Partial<MediaEntry>) => setEntries((all) => all.map((e) => (e.key === key ? { ...e, ...change } : e)))

  const add = (files: FileList | null) => {
    if (!files) return
    for (const file of [...files].slice(0, Math.max(0, max - entries.length))) {
      const kind = file.type.startsWith('image/') ? 'image' : 'video'
      const preview = kind === 'image' ? URL.createObjectURL(file) : null
      if (preview) previews.current.add(preview)
      const key = newKey()
      setEntries((all) => [...all, { key, name: file.name, type: kind, preview, url: null, progress: 0, error: null }])
      uploadFile(file, (p) => patch(key, { progress: p }))
        .then((done) => patch(key, { url: done.url, progress: 1, type: done.type }))
        .catch((e: unknown) => patch(key, { error: e instanceof Error ? e.message : 'That didn’t upload.' }))
    }
    if (input.current) input.current.value = ''
  }

  return (
    <div className="space-y-3">
      {entries.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {entries.map((e) => (
            <li key={e.key} className="relative overflow-hidden rounded-md bg-subtle">
              <div className="flex aspect-square items-center justify-center">
                {e.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={e.preview} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <Icon icon={e.type === 'video' ? Video01Icon : ImageAdd02Icon} size={28} className="text-muted" />
                )}
              </div>
              <p className="truncate px-2 py-1 text-xs text-muted" title={e.name}>
                {e.name}
              </p>
              {!e.url && !e.error && (
                <div className="absolute inset-x-0 bottom-0 h-1 bg-strong" role="progressbar" aria-label={`Uploading ${e.name}`} aria-valuenow={Math.round(e.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-brand transition-[width]" style={{ width: `${Math.round(e.progress * 100)}%` }} />
                </div>
              )}
              {e.error && <p role="alert" className="px-2 pb-2 text-xs text-red-700 dark:text-red-300">{e.error}</p>}
              <button
                type="button"
                onClick={() => setEntries((all) => all.filter((x) => x.key !== e.key))}
                className="absolute top-1 right-1 flex h-9 w-9 items-center justify-center rounded-md bg-black/60 text-white hover:bg-black/80"
                aria-label={`Remove ${e.name}`}
              >
                <Icon icon={Cancel01Icon} size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input ref={input} type="file" accept={MEDIA_ACCEPT} multiple className="sr-only" tabIndex={-1} aria-label="Add pictures or videos" onChange={(e) => add(e.target.files)} />
      {entries.length < max && (
        <Button variant="secondary" onClick={() => input.current?.click()}>
          <Icon icon={ImageAdd02Icon} />
          Add pictures or videos
        </Button>
      )}
    </div>
  )
}
