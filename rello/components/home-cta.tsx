import { ArrowRight01Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'
import { getSession } from '@/lib/auth/session'

/** Same size as the real button, so the page doesn't jump (or show the wrong words) while the session is checked. */
export function HomeCtaPlaceholder() {
  return <div aria-hidden className="mx-auto h-12 w-72 max-w-full animate-pulse rounded-md bg-surface" />
}

/**
 * The home page's one button: "Go to Dashboard" for someone who is signed in, otherwise the sign-up button.
 * Reads the session (cookies), so it goes inside <Suspense> and the rest of the page stays static.
 */
export async function HomeCta() {
  let signedIn = false
  try {
    signedIn = !!(await getSession())
  } catch {
    // database unreachable or not set up: show the sign-up button, which reports it when used
  }
  return (
    <Link href={signedIn ? '/dashboard' : '/signup'} className={buttonClass('primary', 'lg')}>
      {signedIn ? 'Go to Dashboard' : 'Sign up with your email'}
      <Icon icon={ArrowRight01Icon} />
    </Link>
  )
}
