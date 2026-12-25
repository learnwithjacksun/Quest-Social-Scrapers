import { ArrowRight01Icon, CodeIcon, Download04Icon, Key01Icon } from '@hugeicons/core-free-icons'
import { Link } from 'react-router-dom'
import { CodeTabs } from '@/components/code-tabs'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
import { useSession } from '@/lib/gateway'
import { useTitle } from '@/lib/use-title'

const PLATFORMS = [
  ['tiktok', 'TikTok'],
  ['youtube', 'YouTube'],
  ['twitter', 'X'],
  ['instagram', 'Instagram'],
  ['threads', 'Threads'],
  ['duckduckgo', 'DuckDuckGo'],
  ['yandex', 'Yandex'],
] as const

const FEATURES = [
  [CodeIcon, 'One simple API', 'Profiles, posts, comments and search in the same shape on every platform.'],
  [Download04Icon, 'Downloads', 'Paste a link and get the video, images or audio, in the quality you pick.'],
  [Key01Icon, 'Free to start', 'Sign in with your email. Your API key is ready straight away, no password.'],
] as const

export default function LandingPage() {
  useTitle('')
  const user = useSession().data?.user
  return (
    <div className="space-y-16 py-6 sm:py-12">
      <section className="mx-auto max-w-3xl text-center">
        <h1 className="text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">
          Public social data, <span className="text-brand-text">one API</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-balance text-muted">
          Get data and downloads from TikTok, YouTube, X, Instagram and Threads, plus web, image, news and places search from DuckDuckGo and Yandex, without juggling different tools.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to={user ? '/dashboard' : '/signin'} className={buttonClass('primary', 'lg')}>
            {user ? 'Open your dashboard' : 'Get your free API key'}
            <Icon icon={ArrowRight01Icon} />
          </Link>
          <Link to="/docs" className={buttonClass('secondary', 'lg')}>
            Read the docs
          </Link>
        </div>
        <ul className="mt-10 flex flex-wrap justify-center gap-3">
          {PLATFORMS.map(([id, label]) => (
            <li key={id} className="flex items-center gap-2 rounded-full bg-surface py-1.5 pr-4 pl-1.5 text-sm font-semibold">
              <PlatformBadge platform={id} />
              {label}
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {FEATURES.map(([icon, title, text]) => (
          <Card key={title} className="p-6">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <Icon icon={icon} size={22} />
            </span>
            <h2 className="mt-4 text-lg font-bold">{title}</h2>
            <p className="mt-1 text-muted">{text}</p>
          </Card>
        ))}
      </section>

      <section className="mx-auto max-w-3xl">
        <h2 className="mb-3 text-center text-2xl font-bold">Your first request</h2>
        <CodeTabs request={{ method: 'GET', path: '/v1/profiles', query: { platform: 'youtube', user: 'nasa' } }} />
      </section>
    </div>
  )
}
