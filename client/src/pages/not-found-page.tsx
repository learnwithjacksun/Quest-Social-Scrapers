import { Link } from 'react-router-dom'
import { buttonClass } from '@/components/ui/button-styles'
import { useTitle } from '@/lib/use-title'

export function NotFoundPage() {
  useTitle('Page not found')
  return (
    <div className="py-20 text-center">
      <p className="text-6xl font-extrabold text-brand-text">404</p>
      <h1 className="mt-2 text-2xl font-bold">We couldn’t find that page</h1>
      <Link to="/" className={buttonClass('primary', 'md', 'mt-6')}>
        Back to the start
      </Link>
    </div>
  )
}
