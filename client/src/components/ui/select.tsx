import { ArrowDown01Icon } from '@hugeicons/core-free-icons'
import type { SelectHTMLAttributes } from 'react'
import { inputClass } from '@/components/ui/field'
import { Icon } from '@/components/ui/icon'

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  /** Classes for the wrapper: width, visibility, margins. */
  className?: string
}

/** A native select without the browser's arrow, with a chevron icon in its place. */
export function Select({ className = '', children, ...props }: Props) {
  return (
    <span className={`relative block w-full ${className}`}>
      <select {...props} className={`${inputClass} cursor-pointer appearance-none pr-9`}>
        {children}
      </select>
      <Icon
        icon={ArrowDown01Icon}
        size={16}
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted"
      />
    </span>
  )
}
