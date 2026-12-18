import { Logo } from '@/components/logo'
import { ThemeToggle } from '@/components/theme-toggle'

/**
 * The top bar on every page: the brand on the left, the theme toggle on the right.
 * It stays at the top while the page scrolls, with the page blurred behind it. The bar is full width
 * (so the blur reaches the screen edges) and its content sits in a centred column.
 */
export function SiteHeader({ logoHref }: { logoHref?: string }) {
  return (
    <header className="sticky top-0 z-30 bg-canvas supports-backdrop-filter:bg-canvas/70 supports-backdrop-filter:backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-2 px-4 sm:px-6">
        <Logo href={logoHref} />
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
