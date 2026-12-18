import { Calendar03Icon, CheckmarkCircle02Icon, UserAdd01Icon, UserGroupIcon } from '@hugeicons/core-free-icons'
import { SampleBanner } from '@/components/overview/banners'
import { formatCompact, formatInt } from '@/components/overview/format'
import { GetStarted, setupComplete } from '@/components/overview/get-started'
import { ConnectedAccounts, UpcomingPosts } from '@/components/overview/lists'
import { LocalTime } from '@/components/overview/local-time'
import { QuickActions } from '@/components/overview/quick-actions'
import { StatCard } from '@/components/overview/stat-card'
import { ErrorNote } from '@/components/ui/error-note'
import { getOverview } from '@/lib/overview'
import type { Account, OverviewData } from '@/lib/overview/types'

const NA = '—'
const plural = (n: number, one: string, many = `${one}s`) => `${formatInt(n)} ${n === 1 ? one : many}`

/** Followers across the accounts that report them, and what to say about the ones that don't. */
function followersOf(accounts: Account[] | null): { value: string; hint?: string } {
  if (!accounts) return { value: NA }
  if (accounts.length === 0) return { value: '0', hint: 'Connect an account to see this' }
  const known = accounts.filter((a) => a.followers !== undefined)
  if (known.length === 0) return { value: NA, hint: 'Not reported yet' }
  const total = known.reduce((sum, a) => sum + (a.followers ?? 0), 0)
  return { value: formatCompact(total), hint: known.length === accounts.length ? 'across all accounts' : `across ${known.length} of ${accounts.length} accounts` }
}

/** The Overview for this person: their numbers (or the labelled examples), loaded on the server. */
export async function Overview({ email }: { email: string }) {
  return <OverviewView data={await getOverview(email)} />
}

/** Four numbers, what's coming up, and what to do next. Per-account and per-post figures live on their own pages. */
export function OverviewView({ data }: { data: OverviewData }) {
  const { source, reason, notice, accounts, posts } = data
  const sample = source === 'sample'
  const followers = followersOf(accounts)
  const platforms = accounts ? new Set(accounts.map((a) => a.platform)).size : 0
  const next = posts?.upcoming[0]

  // the checklist reads real figures: before Zernio is linked nothing is set up, whatever the sample shows
  const progress = sample ? { linked: false, accounts: 0, scheduled: 0 } : { linked: true, accounts: accounts?.length ?? 0, scheduled: posts?.scheduled ?? 0 }
  // when a section failed we don't know the answer, so say nothing rather than nag about something that may be done
  const showChecklist = sample || (accounts !== null && posts !== null && !setupComplete(progress))

  return (
    <div className="space-y-4 sm:space-y-6">
      {sample ? <SampleBanner expired={reason === 'expired'} notice={notice} /> : notice && <ErrorNote message={notice} />}

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Connected accounts"
          icon={UserGroupIcon}
          value={accounts ? formatInt(accounts.length) : NA}
          hint={accounts ? (accounts.length ? `across ${plural(platforms, 'platform')}` : 'Connect your first account') : undefined}
        />
        <StatCard label="Followers" icon={UserAdd01Icon} value={followers.value} hint={followers.hint} />
        <StatCard label="Published posts" icon={CheckmarkCircle02Icon} value={posts ? formatInt(posts.published) : NA} hint={posts ? 'all time' : undefined} />
        <StatCard
          label="Scheduled posts"
          icon={Calendar03Icon}
          value={posts ? formatInt(posts.scheduled) : NA}
          footer={
            next && (
              <p className="mt-3 rounded-md bg-subtle px-2.5 py-2 text-xs text-muted">
                Next up
                <span className="block font-medium text-ink">
                  <LocalTime iso={next.scheduledFor} />
                </span>
              </p>
            )
          }
        />
      </section>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        <UpcomingPosts posts={posts} className="lg:col-span-2" />
        <QuickActions className="max-lg:order-first" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        <ConnectedAccounts accounts={accounts} className={showChecklist ? 'lg:col-span-2' : 'lg:col-span-3'} />
        {showChecklist && <GetStarted {...progress} />}
      </div>
    </div>
  )
}
