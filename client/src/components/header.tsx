import { Cancel01Icon, Logout03Icon, Menu01Icon } from '@hugeicons/core-free-icons'
import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '@/components/logo'
import { ThemeToggle } from '@/components/theme-toggle'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'
import { useSession, useSignOut } from '@/lib/gateway'

const SIGNED_IN = [
  ['/dashboard', 'Dashboard'],
  ['/play', 'Playground'],
  ['/download', 'Downloads'],
  ['/docs', 'Docs'],
  ['/pricing', 'Pricing'],
  ['/developers', 'API & Developers'],
] as const

const SIGNED_OUT = [
  ['/docs', 'Docs'],
  ['/pricing', 'Pricing'],
] as const

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-surface text-ink' : 'text-muted hover:bg-surface hover:text-ink'}`

export function Header() {
  const session = useSession()
  const user = session.data?.user
  const links = user ? SIGNED_IN : SIGNED_OUT
  const { pathname } = useLocation()
  // the menu is open for the page it was opened on, so going somewhere closes it
  const [openOn, setOpenOn] = useState<string>()
  const open = openOn === pathname
  const navigate = useNavigate()
  const signOut = useSignOut()

  const leave = () => signOut.mutate(undefined, { onSuccess: () => navigate('/') })

  return (
    <header className="sticky top-0 z-30 bg-canvas/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:px-6">
        <Logo to={user ? '/dashboard' : '/'} />
        <nav aria-label="Main" className="ml-6 hidden items-center gap-1 lg:flex">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} className={navClass}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          {user ? (
            <button type="button" onClick={leave} className={buttonClass('ghost', 'md', 'max-lg:hidden')} title={user.email}>
              <Icon icon={Logout03Icon} />
              Sign out
            </button>
          ) : (
            session.data && (
              <Link to="/signin" className={buttonClass('primary', 'md')}>
                Sign in
              </Link>
            )
          )}
          <button
            type="button"
            className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-subtle lg:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpenOn(open ? undefined : pathname)}
          >
            <Icon icon={open ? Cancel01Icon : Menu01Icon} size={22} />
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-menu" aria-label="Menu" className="bg-canvas px-4 pb-3 lg:hidden">
          <ul className="space-y-1">
            {links.map(([to, label]) => (
              <li key={to}>
                <NavLink to={to} className={(s) => `flex min-h-12 items-center !text-base ${navClass(s)}`}>
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
          {user && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-surface p-3">
              <span className="min-w-0 truncate text-sm text-muted">{user.email}</span>
              <button type="button" onClick={leave} className={buttonClass('secondary', 'md')}>
                Sign out
              </button>
            </div>
          )}
        </nav>
      )}
    </header>
  )
}
