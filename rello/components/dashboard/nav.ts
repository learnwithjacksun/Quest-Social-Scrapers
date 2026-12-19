import {
  Analytics01Icon,
  Calendar03Icon,
  Compass01Icon,
  DashboardSquare01Icon,
  Download02Icon,
  File02Icon,
  FlashIcon,
  InboxIcon,
  PencilEdit02Icon,
  Search01Icon,
  Settings02Icon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons'
import type { IconSvgElement } from '@hugeicons/react'

export type NavItem = { href: string; label: string; icon: IconSvgElement }

export type NavGroup = { label?: string; items: readonly NavItem[] }

/** The dashboard's pages, grouped as the sidebar shows them. Each is an app/dashboard/<name>/page.tsx. */
export const NAV_GROUPS: readonly NavGroup[] = [
  { items: [{ href: '/dashboard', label: 'Overview', icon: DashboardSquare01Icon }] },
  {
    // what Rello is for: finding content and saving media without opening the social apps (data from the scraper API)
    label: 'Explore',
    items: [
      { href: '/dashboard/discover', label: 'Discover', icon: Compass01Icon },
      { href: '/dashboard/search', label: 'Search', icon: Search01Icon },
      { href: '/dashboard/downloads', label: 'Downloads', icon: Download02Icon },
    ],
  },
  {
    // publishing is optional (it needs a linked Zernio account), so it comes after
    label: 'Publish',
    items: [
      { href: '/dashboard/compose', label: 'Compose', icon: PencilEdit02Icon },
      { href: '/dashboard/calendar', label: 'Calendar', icon: Calendar03Icon },
      { href: '/dashboard/posts', label: 'Posts', icon: File02Icon },
    ],
  },
  {
    label: 'Manage',
    items: [
      { href: '/dashboard/inbox', label: 'Inbox', icon: InboxIcon },
      { href: '/dashboard/accounts', label: 'Accounts', icon: UserGroupIcon },
      { href: '/dashboard/analytics', label: 'Analytics', icon: Analytics01Icon },
      { href: '/dashboard/automations', label: 'Automations', icon: FlashIcon },
    ],
  },
]

/** Every page in the groups, in order. */
export const NAV: readonly NavItem[] = NAV_GROUPS.flatMap((g) => g.items)

/** Pinned to the bottom of the sidebar, apart from the rest. */
export const SETTINGS: NavItem = { href: '/dashboard/settings', label: 'Settings', icon: Settings02Icon }

const HOME = '/dashboard'

/** Whether `href` is the page `pathname` is on (or a page inside it). Overview is only itself: every page is under /dashboard. */
export function isActive(pathname: string, href: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (href === HOME) return path === HOME
  return path === href || path.startsWith(`${href}/`)
}
