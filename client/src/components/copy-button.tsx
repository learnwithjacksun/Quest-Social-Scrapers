import { Copy01Icon, Tick02Icon } from '@hugeicons/core-free-icons'
import { useState } from 'react'
import { toast } from 'sonner'
import { buttonClass, type ButtonVariant } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'

export function CopyButton({
  text,
  label = 'Copy',
  variant = 'secondary',
  className = '',
}: {
  text: string
  label?: string
  variant?: ButtonVariant
  className?: string
}) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className={buttonClass(variant, 'sm', className)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        } catch {
          toast.error('Couldn’t copy. Select the text and copy it yourself.')
        }
      }}
    >
      <Icon icon={done ? Tick02Icon : Copy01Icon} size={16} />
      {done ? 'Copied' : label}
    </button>
  )
}
