'use client'

import { useFormStatus } from 'react-dom'
import { Button } from '@/components/ui/button'
import { ZernioMark } from '@/components/zernio-mark'

/** Submit button for a <form action={startZernioLink}>, in Zernio's brand colour; shows it is working while Zernio's page is fetched. */
export function ZernioLinkButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant="zernio" size="lg" className="w-full sm:w-auto" busy={pending}>
      {!pending && <ZernioMark size={20} />}
      {children}
    </Button>
  )
}
