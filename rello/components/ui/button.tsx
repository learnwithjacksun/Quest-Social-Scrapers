import type { ButtonHTMLAttributes } from 'react'
import { buttonClass, type ButtonSize, type ButtonVariant } from '@/components/ui/button-styles'
import { Loader } from '@/components/ui/loader'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; busy?: boolean }

export function Button({ variant, size, busy, disabled, className, children, type = 'button', ...rest }: Props) {
  return (
    <button type={type} disabled={disabled || busy} className={buttonClass(variant, size, className)} {...rest}>
      {busy && <Loader size={18} />}
      {children}
    </button>
  )
}
