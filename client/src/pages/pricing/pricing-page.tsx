import { ArrowRight01Icon, Tick02Icon } from '@hugeicons/core-free-icons'
import { Link } from 'react-router-dom'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
import { useSession } from '@/lib/gateway'
import { useTitle } from '@/lib/use-title'

const INCLUDED = [
  'Every endpoint: profiles, posts, comments and search',
  'TikTok, YouTube, X, Instagram and Threads',
  'Web, image, video, news and places search (DuckDuckGo and Yandex)',
  'Media downloads and ZIP bundles',
  'Background jobs with webhooks and CSV / NDJSON export',
  'Up to 5 named API keys',
  '120 requests per minute',
  'Usage tracking in your dashboard',
] as const

const FAQ = [
  ['Is it really free?', 'Yes. Sign in with your email and everything on this page is yours. No card, no trial, no password.'],
  ['Is there a request limit?', 'There is no monthly cap. To keep the service fast for everyone, each account can make 120 requests per minute.'],
  ['Will it stay free?', 'It is free today. If plans are added later, your account and its usage history stay yours, and we will tell you before anything changes.'],
  ['What data do I get?', 'Public data only: what anyone can see without logging in. Private accounts and logged-in content are not available.'],
] as const

export default function PricingPage() {
  useTitle('Pricing')
  const user = useSession().data?.user
  return (
    <div className="mx-auto max-w-3xl space-y-12 py-6 sm:py-10">
      <header className="text-center">
        <h1 className="text-3xl font-extrabold tracking-tight text-balance sm:text-5xl">Simple pricing</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-balance text-muted">One plan, and it costs nothing.</p>
      </header>

      <Card className="mx-auto max-w-md p-6 sm:p-8">
        <h2 className="text-lg font-bold">Free</h2>
        <p className="mt-2 flex items-baseline gap-2">
          <span className="text-5xl font-extrabold tracking-tight">$0</span>
          <span className="text-muted">free for everyone</span>
        </p>
        <Link to={user ? '/dashboard' : '/signin'} className={buttonClass('primary', 'lg', 'mt-6 w-full')}>
          {user ? 'Open your dashboard' : 'Get your free API key'}
          <Icon icon={ArrowRight01Icon} />
        </Link>
        <ul className="mt-6 space-y-3">
          {INCLUDED.map((item) => (
            <li key={item} className="flex gap-3">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-text">
                <Icon icon={Tick02Icon} size={13} />
              </span>
              {item}
            </li>
          ))}
        </ul>
      </Card>

      <section>
        <h2 className="mb-4 text-xl font-bold">Questions</h2>
        <dl className="grid gap-4 sm:grid-cols-2">
          {FAQ.map(([q, a]) => (
            <Card key={q} className="p-5">
              <dt className="font-bold">{q}</dt>
              <dd className="mt-1 text-muted">{a}</dd>
            </Card>
          ))}
        </dl>
        <p className="mt-6 text-center text-sm text-muted">
          Limits in detail are in the{' '}
          <Link to="/docs/limits" className="font-semibold text-brand-text hover:underline">
            docs
          </Link>
          .
        </p>
      </section>
    </div>
  )
}
