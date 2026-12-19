'use client'

import { useState } from 'react'
import { useFormStatus } from 'react-dom'
import { Button } from '@/components/ui/button'

function Yes({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant="danger" size="sm" busy={pending}>
      {label}
    </Button>
  )
}

/**
 * A button for something that can't be undone: the first click asks "Sure?", the second does it. It is a form (so it
 * works as a Server Action `action`), with the given hidden fields.
 */
export function ConfirmButton({
  action, fields, label, question, confirmLabel = label, danger = false,
}: {
  action: (formData: FormData) => void | Promise<void>
  fields: Record<string, string>
  label: string
  question: string
  confirmLabel?: string
  /** the first button is red too, for the one thing that deserves it (deleting an account) */
  danger?: boolean
}) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <Button variant={danger ? 'danger' : 'ghost'} size="sm" onClick={() => setAsking(true)}>
        {label}
      </Button>
    )
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <span className="text-sm text-muted">{question}</span>
      <Yes label={confirmLabel} />
      <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>
        Keep
      </Button>
    </form>
  )
}
