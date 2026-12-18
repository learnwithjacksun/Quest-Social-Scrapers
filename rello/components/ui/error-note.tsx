import { Alert02Icon } from '@hugeicons/core-free-icons'
import { Icon } from '@/components/ui/icon'

export function ErrorNote({ message }: { message: string }) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-md bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
      <Icon icon={Alert02Icon} />
      <span className="min-w-0 flex-1">{message}</span>
    </div>
  )
}
