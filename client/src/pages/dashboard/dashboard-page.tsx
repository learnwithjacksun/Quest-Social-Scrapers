import { ArrowRight01Icon, BookOpen01Icon, CodeIcon, Download04Icon, Key01Icon } from '@hugeicons/core-free-icons'
import { Link } from 'react-router-dom'
import { PlatformBadge } from '@/components/platform-badge'
import { Card, PageTitle } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
import { Empty, ErrorNote, Skeleton } from '@/components/ui/states'
import { errorMessage } from '@/lib/api'
import { bytes, num } from '@/lib/format'
import { type Usage, useMe } from '@/lib/gateway'
import { useTitle } from '@/lib/use-title'

const PLATFORM_NAME: Record<string, string> = { tiktok: 'TikTok', youtube: 'YouTube', twitter: 'X', instagram: 'Instagram', threads: 'Threads', yandex: 'Yandex', duckduckgo: 'DuckDuckGo' }

const STEPS = [
  ['/developers', Key01Icon, 'Your API keys', 'Create, replace or revoke the keys your apps use.'],
  ['/play', CodeIcon, 'Try a request', 'Pick a platform and an action, and see the answer.'],
  ['/download', Download04Icon, 'Download media', 'Paste a post link and save the video or images.'],
  ['/docs', BookOpen01Icon, 'Read the docs', 'Short guides with copy-paste examples.'],
] as const

export default function DashboardPage() {
  useTitle('Dashboard')
  const me = useMe()
  return (
    <>
      <PageTitle title="Welcome">{me.data ? `Signed in as ${me.data.email}. Everything is free for now.` : 'Loading your account…'}</PageTitle>

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {STEPS.map(([to, icon, title, text]) => (
          <li key={to}>
            <Link to={to} className="group flex h-full flex-col rounded-2xl bg-surface p-5 hover:bg-subtle">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
                <Icon icon={icon} size={20} />
              </span>
              <span className="mt-3 flex items-center gap-1 font-bold">
                {title}
                <Icon icon={ArrowRight01Icon} size={16} className="opacity-0 transition-opacity group-hover:opacity-100" />
              </span>
              <span className="mt-1 text-sm text-muted">{text}</span>
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mt-10 mb-3 text-lg font-bold">Your usage</h2>
      {me.isPending && <Skeleton className="h-40" />}
      {me.isError && <ErrorNote message={errorMessage(me.error)} onRetry={() => void me.refetch()} />}
      {me.data && <UsagePanel usage={me.data.usage} />}
    </>
  )
}

function UsagePanel({ usage }: { usage: Usage }) {
  const platforms = Object.entries(usage.by_platform).sort((a, b) => b[1] - a[1])
  const maxPlatform = Math.max(1, ...platforms.map(([, n]) => n))
  const days = usage.by_day.slice(-14)
  const maxDay = Math.max(1, ...days.map((d) => d.requests))
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Requests today" value={num(usage.today.requests)} />
        <Stat label="Last 30 days" value={num(usage.last_30_days.requests)} />
        <Stat label="Files downloaded" value={num(usage.downloads.last_30_days.files)} />
        <Stat label="Data downloaded" value={usage.downloads.last_30_days.bytes ? bytes(usage.downloads.last_30_days.bytes) : '0 MB'} />
      </div>
      {platforms.length === 0 ? (
        <Empty title="No requests yet">
          <Link to="/play" className="text-brand-text underline">
            Make your first one in the playground.
          </Link>
        </Empty>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <Card className="space-y-3 p-5">
            <h3 className="font-semibold">By platform</h3>
            {platforms.map(([p, n]) => (
              <div key={p} className="flex items-center gap-3 text-sm">
                <PlatformBadge platform={p} size="sm" />
                <span className="w-20">{PLATFORM_NAME[p] ?? p}</span>
                <div className="h-2 flex-1 rounded-full bg-subtle">
                  <div className="h-2 rounded-full bg-brand" style={{ width: `${(n / maxPlatform) * 100}%` }} />
                </div>
                <span className="w-12 text-right tabular-nums">{num(n)}</span>
              </div>
            ))}
          </Card>
          <Card className="p-5">
            <h3 className="font-semibold">Recent activity</h3>
            <div className="mt-4 flex h-32 items-end gap-1">
              {days.map((d) => (
                <div
                  key={d.day}
                  className="max-w-10 flex-1 rounded-t-md bg-brand"
                  style={{ height: `${Math.max(4, (d.requests / maxDay) * 100)}%` }}
                  title={`${d.day}: ${num(d.requests)} requests`}
                />
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </Card>
  )
}
