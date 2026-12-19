'use client'

import { Cancel01Icon, ClipboardIcon, Link01Icon } from '@hugeicons/core-free-icons'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/field'
import { Icon } from '@/components/ui/icon'

const fieldButton = 'flex min-h-9 items-center gap-1 rounded-md px-2 text-sm font-semibold text-muted hover:bg-strong hover:text-ink'

/** Paste a link, find its media. The link goes in the address bar (?url=), so a result can be shared or reloaded. */
export function LinkForm({ initial }: { initial: string }) {
  const router = useRouter()
  const [text, setText] = useState(initial)
  const [pending, start] = useTransition()
  const field = useRef<HTMLInputElement>(null)

  const go = (value: string) => start(() => router.push(value ? `/dashboard/downloads?url=${encodeURIComponent(value)}` : '/dashboard/downloads'))

  const paste = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim()
      if (!clip) return toast.info('Your clipboard is empty.')
      setText(clip)
      field.current?.focus()
    } catch {
      // blocked by the browser or the person: pasting by hand still works
      toast.error('Could not read the clipboard. Paste the link into the box instead.')
    }
  }

  return (
    <form
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault()
        const value = text.trim()
        if (value) go(value)
      }}
    >
      <div className="relative flex-1">
        <input
          ref={field}
          name="url"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="https://www.youtube.com/watch?v=…"
          aria-label="Post link"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={2048}
          required
          className={`${inputClass} min-h-12! ${text ? 'pr-36' : 'pr-24'}`}
        />
        <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
          {text && (
            <button
              type="button"
              onClick={() => {
                setText('')
                go('')
                field.current?.focus()
              }}
              className={fieldButton}
              aria-label="Clear link"
            >
              <Icon icon={Cancel01Icon} size={16} />
              Clear
            </button>
          )}
          <button type="button" onClick={() => void paste()} className={fieldButton} aria-label="Paste link from clipboard">
            <Icon icon={ClipboardIcon} size={16} />
            Paste
          </button>
        </div>
      </div>
      <Button type="submit" size="lg" busy={pending}>
        {!pending && <Icon icon={Link01Icon} />}
        Find media
      </Button>
    </form>
  )
}
