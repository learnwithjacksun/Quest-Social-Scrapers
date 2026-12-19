import { Tick02Icon } from '@hugeicons/core-free-icons'
import { PlatformBadge } from '@/components/platform-badge'
import { Icon } from '@/components/ui/icon'

/**
 * One platform in a row of tabs. From `sm` up: the logo and the name. On phones only the logo (the name stays for
 * screen readers), and the selected one wears a check, so the row stays short and still says what is chosen.
 */
export function PlatformTab({ platform, name, active }: { platform: string; name: string; active: boolean }) {
  return (
    <>
      <span className="relative inline-flex">
        <span className="sm:hidden">
          <PlatformBadge platform={platform} size="md" />
        </span>
        <span className="max-sm:hidden">
          <PlatformBadge platform={platform} size="sm" />
        </span>
        {active && (
          <span className="absolute -right-1 -bottom-1 flex h-4 w-4 items-center justify-center rounded-full bg-brand text-white ring-2 ring-white sm:hidden dark:ring-strong">
            <Icon icon={Tick02Icon} size={10} />
          </span>
        )}
      </span>
      <span className="max-sm:sr-only">{name}</span>
    </>
  )
}
