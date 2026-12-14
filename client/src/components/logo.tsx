import { Link } from 'react-router-dom'

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="flex items-center gap-2 text-base font-extrabold tracking-tight whitespace-nowrap">
      <img src="/favicon.svg" alt="" className="h-7 w-7" />
      <span>
        Social <span className="text-brand-text">Scraper</span>
      </span>
    </Link>
  )
}
