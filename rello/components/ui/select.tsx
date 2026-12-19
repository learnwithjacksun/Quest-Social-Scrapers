import { ArrowDown01Icon } from '@hugeicons/core-free-icons'
import type { ComponentProps } from 'react'
import { inputClass } from '@/components/ui/field'
import { Icon } from '@/components/ui/icon'

/**
 * Every dropdown in Rello is this one: the browser's own arrow is switched off (`appearance-none`) and the same
 * chevron-down icon as the rest of the app sits on the right. `className` is for the box around it (width, e.g.
 * `w-auto!`, `sm:w-40`); `selectClassName` is for the select itself (e.g. `font-normal`). Looks and focus come from
 * `inputClass`, so it matches the text inputs.
 */
export function Select({ className = '', selectClassName = '', children, ...props }: ComponentProps<'select'> & { selectClassName?: string }) {
  return (
    <div className={`relative w-full ${className}`}>
      <select {...props} className={`${inputClass} cursor-pointer appearance-none truncate pr-10 ${selectClassName}`}>
        {children}
      </select>
      <Icon icon={ArrowDown01Icon} size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
    </div>
  )
}
