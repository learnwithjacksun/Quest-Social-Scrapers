'use client'

import { Download02Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Suspense, type ReactNode } from 'react'
import { isActive, NAV_GROUPS, SETTINGS, type NavItem } from '@/components/dashboard/nav'
import { Logo } from '@/components/logo'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors lg:min-h-8 ${
        active
          ? 'bg-brand/15 font-semibold text-brand-text dark:bg-strong dark:text-white'
          : 'font-medium text-muted hover:bg-subtle hover:text-ink'
      }`}
    >
      <Icon icon={item.icon} size={20} />
      {item.label}
    </Link>
  )
}

/** The links, with `pathname` deciding which is current (null: none, until the address is known). */
export function NavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Main" className="-mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1">
      {NAV_GROUPS.map((group, i) => (
        <div key={group.label ?? i} className="flex flex-col gap-0.5">
          {group.label && <p className="px-3 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">{group.label}</p>}
          {group.items.map((item) => (
            <NavLink key={item.href} item={item} active={pathname !== null && isActive(pathname, item.href)} />
          ))}
        </div>
      ))}
    </nav>
  )
}

export function SettingsLink({ pathname }: { pathname: string | null }) {
  return <NavLink item={SETTINGS} active={pathname !== null && isActive(pathname, SETTINGS.href)} />
}

// On a page whose address has a part Next only learns per request (/posts/[id]), the address can't be read while the
// page is prerendered, so these wait for it inside a Suspense boundary and the links show meanwhile without a current one.
function LiveNavLinks() {
  return <NavLinks pathname={usePathname()} />
}

function LiveSettingsLink() {
  return <SettingsLink pathname={usePathname()} />
}

/**
 * The brand, the main action, the links and (at the bottom) whatever `footer` is: shown in the fixed sidebar on
 * desktop and in the drawer on phones. `onNavigate` runs when any link in it is clicked (the drawer closes itself,
 * even when the link is the page you are on).
 */
export function SidebarContent({ onNavigate, footer }: { onNavigate?: () => void; footer?: ReactNode }) {
  return (
    <div
      className="flex h-full flex-col gap-3 p-4"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a')) onNavigate?.()
      }}
    >
      <div className="flex h-10 items-center px-2">
        <Logo href="/dashboard" />
      </div>

      <Link href="/dashboard/downloads" className={buttonClass('primary', 'md', 'w-full')}>
        <Icon icon={Download02Icon} />
        Download Clip
      </Link>

      <Suspense fallback={<NavLinks pathname={null} />}>
        <LiveNavLinks />
      </Suspense>

      <div className="flex shrink-0 flex-col gap-2">
        {footer}
        <Suspense fallback={<SettingsLink pathname={null} />}>
          <LiveSettingsLink />
        </Suspense>
      </div>
    </div>
  )
}
