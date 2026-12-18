'use client'

import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { CODE_LENGTH as LENGTH } from '@/lib/auth/constants'

const digits = (s: string) => s.replace(/\D/g, '')

/**
 * One box per digit of the sign-in code. Typing moves forward, Backspace moves back,
 * and pasting (or the phone's "from email" autofill) fills all of them.
 */
export function CodeInput({
  value,
  onChange,
  onComplete,
  invalid,
}: {
  value: string
  onChange: (code: string) => void
  onComplete: (code: string) => void
  invalid?: boolean
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const focus = (i: number) => boxes.current[Math.max(0, Math.min(LENGTH - 1, i))]?.focus()

  /** Puts `text` in from box `at`, and moves on. */
  const fill = (at: number, text: string) => {
    // a whole code replaces everything, wherever the cursor was
    const start = text.length >= LENGTH ? 0 : Math.min(at, value.length)
    const next = (value.slice(0, start) + text + value.slice(start + text.length)).slice(0, LENGTH)
    onChange(next)
    focus(start + text.length)
    if (next.length === LENGTH && next !== value) onComplete(next)
  }

  const keyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault()
      const at = value[i] ? i : i - 1
      if (at >= 0) onChange(value.slice(0, at) + value.slice(at + 1))
      focus(at)
    } else if (e.key === 'ArrowLeft') focus(i - 1)
    else if (e.key === 'ArrowRight') focus(i + 1)
  }

  const paste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    const text = digits(e.clipboardData.getData('text')).slice(0, LENGTH)
    if (text) fill(i, text)
  }

  return (
    <div
      role="group"
      aria-label={`${LENGTH}-digit code`}
      className="grid gap-2"
      style={{ gridTemplateColumns: `repeat(${LENGTH}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el
          }}
          className={`h-14 w-full min-w-0 rounded-md border bg-subtle text-center text-2xl font-bold focus:outline-3 focus:outline-offset-0 ${
            // same focus look as the email input (blue border + flush soft ring); red when the code was refused
            invalid
              ? 'border-red-500 focus:border-red-500 focus:outline-red-500/30'
              : 'border-transparent focus:border-brand focus:outline-focus'
          }`}
          aria-label={`Digit ${i + 1}`}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoFocus={i === 0}
          value={value[i] ?? ''}
          onChange={(e) => {
            const typed = digits(e.target.value)
            if (!typed) return
            // one box can receive the new digit next to its old one, or a whole autofilled code
            fill(i, typed.length === 2 && value[i] ? typed.replace(value[i]!, '') || value[i]! : typed)
          }}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => keyDown(i, e)}
          onPaste={(e) => paste(i, e)}
        />
      ))}
    </div>
  )
}
