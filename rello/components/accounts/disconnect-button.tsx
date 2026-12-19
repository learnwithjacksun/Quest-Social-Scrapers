'use client'

import { useState } from 'react'
import { useFormStatus } from 'react-dom'
import { Button } from '@/components/ui/button'
import { disconnectAccount } from '@/lib/accounts/actions'

function Confirm() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant="danger" size="sm" busy={pending}>
      Disconnect
    </Button>
  )
}

/** "Disconnect" asks once before it does anything: removing an account from Zernio can't be undone from Rello. */
export function DisconnectButton({ accountId, name }: { accountId: string; name: string }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setAsking(true)} aria-label={`Disconnect ${name}`}>
        Disconnect
      </Button>
    )
  }
  return (
    <form action={disconnectAccount} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="account" value={accountId} />
      <span className="text-sm text-muted">Disconnect {name}?</span>
      <Confirm />
      <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>
        Keep
      </Button>
    </form>
  )
}
