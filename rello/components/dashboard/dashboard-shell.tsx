'use client'

import { Cancel01Icon, SidebarLeft01Icon } from '@hugeicons/core-free-icons'
import { usePathname } from 'next/navigation'
import { Suspense, useEffect, useRef, useState, type RefObject } from 'react'
import { SidebarContent } from '@/components/dashboard/sidebar-content'
import { ThemeToggle } from '@/components/theme-toggle'
import { Icon } from '@/components/ui/icon'

/**
 * A floating control: a shaded fill (no ring), translucent with the page blurred behind it (solid where backdrop
 * blur isn't supported). The buttons inside darken one more step (bg-strong) on hover.
 */
const floating =
  'fixed top-3 z-30 rounded-lg bg-subtle supports-backdrop-filter:bg-subtle/80 supports-backdrop-filter:backdrop-blur-md'

/** Closes the drawer when the address changes (read inside Suspense: see SidebarContent). Renders nothing. */
function CloseOnNavigate({ drawer }: { drawer: RefObject<HTMLDialogElement | null> }) {
  const pathname = usePathname()
  useEffect(() => {
    drawer.current?.close()
  }, [pathname, drawer])
  return null
}

/**
 * The frame around every dashboard page. No header: on desktop (lg and up) the sidebar is always there, and the
 * theme toggle and user menu float at the top right. On phones the sidebar is a drawer, opened from a floating
 * button at the top left.
 */
export function DashboardShell({
  children,
  userMenu,
  sidebarFooter,
}: {
  children: React.ReactNode
  userMenu: React.ReactNode
  sidebarFooter?: React.ReactNode
}) {
  const drawer = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)

  const closeDrawer = () => drawer.current?.close()

  // widening the window to desktop size shows the real sidebar, so a still-open drawer would only be in the way
  useEffect(() => {
    const desktop = matchMedia('(min-width: 1024px)')
    const onChange = () => desktop.matches && drawer.current?.close()
    desktop.addEventListener('change', onChange)
    return () => desktop.removeEventListener('change', onChange)
  }, [])

  return (
    <div className="flex flex-1">
      <Suspense fallback={null}>
        <CloseOnNavigate drawer={drawer} />
      </Suspense>
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 bg-surface lg:block">
        <SidebarContent footer={sidebarFooter} />
      </aside>

      {/* showModal() makes the page behind inert and gives focus handling and Esc for free */}
      <dialog
        ref={drawer}
        aria-label="Menu"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          // only the dimmed area outside the panel is the <dialog> itself (it has no padding)
          if (e.target === e.currentTarget) closeDrawer()
        }}
        className="m-0 mr-auto h-svh max-h-none w-72 max-w-[85vw] bg-surface p-0 text-ink backdrop:bg-black/40 backdrop:backdrop-blur-sm"
      >
        <div className="relative h-full">
          <SidebarContent onNavigate={closeDrawer} footer={sidebarFooter} />
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close menu"
            className="absolute top-3.5 right-3 flex h-11 w-11 items-center justify-center rounded-md text-muted transition-colors hover:bg-subtle hover:text-ink"
          >
            <Icon icon={Cancel01Icon} size={20} />
          </button>
        </div>
      </dialog>

      <button
        type="button"
        onClick={() => {
          drawer.current?.showModal()
          setOpen(true)
        }}
        aria-label="Open menu"
        aria-expanded={open}
        className={`${floating} left-3 flex h-9 w-9 items-center justify-center text-ink transition-colors hover:bg-strong lg:hidden`}
      >
        <Icon icon={SidebarLeft01Icon} size={18} />
      </button>

      <div className={`${floating} right-3 flex items-center gap-0.5 p-0.5`}>
        <ThemeToggle compact className="bg-transparent hover:bg-strong" />
        {userMenu}
      </div>

      {/* top padding keeps the first line clear of the floating controls; later content scrolls under their blur */}
      <main className="min-w-0 flex-1 px-4 pt-16 pb-10 sm:px-6">{children}</main>
    </div>
  )
}
