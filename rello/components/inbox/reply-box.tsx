'use client'

import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/field'
import type { ActionResult } from './use-action'
import { useAction } from './use-action'

/**
 * A short text box with a Send button, for answering a comment or a message. `send` is the Server Action to run;
 * the box empties when it worked and keeps what was typed when it didn't.
 */
export function ReplyBox({
  label, placeholder, submitLabel = 'Send', send, onSent, onCancel, rows = 2, autoFocus = false,
}: {
  label: string
  placeholder: string
  submitLabel?: string
  send: (message: string) => Promise<ActionResult>
  onSent?: () => void
  onCancel?: () => void
  rows?: number
  autoFocus?: boolean
}) {
  const id = useId()
  const [text, setText] = useState('')
  const { pending, error, run } = useAction()
  const empty = text.trim().length === 0

  async function submit() {
    if (empty || pending) return
    await run(() => send(text.trim()), () => {
      setText('')
      onSent?.()
    })
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <label htmlFor={id} className="sr-only">{label}</label>
      <textarea
        id={id}
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // Ctrl/Cmd+Enter sends, like most chat boxes; plain Enter stays a new line (phones have no other way to write two lines)
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            void submit()
          }
        }}
        rows={rows}
        maxLength={2000}
        placeholder={placeholder}
        autoFocus={autoFocus}
        disabled={pending}
        className={`${inputClass} resize-y py-2.5`}
      />
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      <div className="flex items-center gap-2">
        <Button type="submit" variant="primary" size="sm" busy={pending} disabled={empty}>{submitLabel}</Button>
        {onCancel && <Button variant="ghost" size="sm" onClick={onCancel} disabled={pending}>Cancel</Button>}
      </div>
    </form>
  )
}
