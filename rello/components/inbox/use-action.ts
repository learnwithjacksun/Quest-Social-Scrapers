'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

export type ActionResult = { ok: true } | { ok: false; error: string }

/**
 * Runs one of the inbox Server Actions for a button: shows it as busy, keeps the error to show beside it, and
 * refreshes the page's data when it worked. Returns whether it worked, so a form can clear itself.
 */
export function useAction() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run(action: () => Promise<ActionResult>, after?: () => void): Promise<boolean> {
    setError(null)
    return new Promise((resolve) => {
      start(async () => {
        let result: ActionResult
        try {
          result = await action()
        } catch {
          result = { ok: false, error: 'That didn’t go through. Check your connection and try again.' }
        }
        if (result.ok) {
          after?.()
          router.refresh()
        } else {
          setError(result.error)
        }
        resolve(result.ok)
      })
    })
  }

  return { pending, error, run, clearError: () => setError(null) }
}
