import {
  Analytics01Icon,
  ArrowRight01Icon,
  Compass01Icon,
  Download02Icon,
  PencilEdit02Icon,
  Search01Icon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'

const ACTIONS = [
  { href: '/dashboard/discover', title: 'Discover', desc: 'See what’s trending', icon: Compass01Icon },
  { href: '/dashboard/downloads', title: 'Downloads', desc: 'Save photos and videos', icon: Download02Icon },
  { href: '/dashboard/compose', title: 'New post', desc: 'Write and schedule', icon: PencilEdit02Icon },
  { href: '/dashboard/accounts', title: 'Accounts', desc: 'Add or manage profiles', icon: UserGroupIcon },
] as const

/** The things people open Rello to do, one tap away. */
export function QuickActions({ className = '' }: { className?: string }) {
  return (
    <Card className={`min-w-0 p-4 sm:p-5 ${className}`}>
      <h2 className="mb-3 text-base font-semibold">Quick actions</h2>
      <div className="grid grid-cols-2 gap-2">
        <Link
          href="/dashboard/search"
          className="group col-span-2 flex items-center gap-3 rounded-md bg-brand p-3 text-white transition-colors hover:bg-brand-hover"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/20">
            <Icon icon={Search01Icon} size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Search</span>
            <span className="block text-xs text-white/80">Find posts, creators and topics</span>
          </span>
          <Icon icon={ArrowRight01Icon} size={18} className="transition-transform group-hover:translate-x-0.5" />
        </Link>

        {ACTIONS.map((a) => (
          <Link key={a.href} href={a.href} className="flex flex-col gap-2 rounded-md bg-subtle p-3 transition-colors hover:bg-strong">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-surface text-brand-text">
              <Icon icon={a.icon} size={18} />
            </span>
            <span>
              <span className="block text-sm font-semibold">{a.title}</span>
              <span className="block text-xs text-muted">{a.desc}</span>
            </span>
          </Link>
        ))}

        <Link
          href="/dashboard/analytics"
          className="col-span-2 flex items-center gap-3 rounded-md bg-subtle p-3 transition-colors hover:bg-strong"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface text-brand-text">
            <Icon icon={Analytics01Icon} size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Analytics</span>
            <span className="block text-xs text-muted">Dig into the numbers</span>
          </span>
          <Icon icon={ArrowRight01Icon} size={18} className="text-muted" />
        </Link>
      </div>
    </Card>
  )
}
