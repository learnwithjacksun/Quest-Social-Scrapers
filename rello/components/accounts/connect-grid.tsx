import { Add01Icon } from '@hugeicons/core-free-icons'
import { PlatformBadge } from '@/components/platform-badge'
import { Icon } from '@/components/ui/icon'
import { connectAccount } from '@/lib/accounts/actions'
import { PLATFORMS } from '@/lib/zernio/platforms'

/** Pick a platform to connect: each is a small form that sends the person to sign in there (through Zernio). */
export function ConnectGrid() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {PLATFORMS.map((p) => (
        <form key={p.id} action={connectAccount}>
          <input type="hidden" name="platform" value={p.id} />
          <button
            type="submit"
            className="flex min-h-12 w-full items-center gap-3 rounded-lg bg-surface px-3 text-left text-sm font-semibold transition-colors hover:bg-subtle"
          >
            <PlatformBadge platform={p.id} size="md" />
            <span className="min-w-0 flex-1 truncate">{p.label}</span>
            <Icon icon={Add01Icon} size={16} className="shrink-0 text-muted" />
          </button>
        </form>
      ))}
    </div>
  )
}
