import { CheckmarkBadge01Icon } from '@hugeicons/core-free-icons'
import { Icon } from '@/components/ui/icon'

export function Verified() {
  return (
    <span title="Verified" className="inline-flex shrink-0 text-brand-text">
      <Icon icon={CheckmarkBadge01Icon} size={14} />
      <span className="sr-only">Verified</span>
    </span>
  )
}
