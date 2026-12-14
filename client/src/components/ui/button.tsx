import type { ButtonHTMLAttributes } from 'react'
import { buttonClass, type ButtonSize, type ButtonVariant } from '@/components/ui/button-styles'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; busy?: boolean }

export function Button({ variant, size, busy, disabled, className, children, type = 'button', ...rest }: Props) {
  return (
    <button type={type} disabled={disabled || busy} className={buttonClass(variant, size, className)} {...rest}>
      {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />}
      {children}
    </button>
  )
}
