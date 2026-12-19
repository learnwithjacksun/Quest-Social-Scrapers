import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { FeedView } from '@/components/discover/feed-view'
import { PlatformTab } from '@/components/discover/platform-tab'
import { RecentTab, SavedTab } from '@/components/discover/library-tabs'
import { FilterSelect } from '@/components/explore/filter-select'
import { PostGridSkeleton } from '@/components/explore/states'
import { LinkChips, LinkTabs } from '@/components/explore/tabs'
import { PageTitle } from '@/components/page-title'
import { getSession } from '@/lib/auth/session'
import { DISCOVER_SOURCES, HAS_REGION, REGIONS } from '@/lib/explore/catalog'
import { loadTrendPlaces } from '@/lib/explore/feeds'
import { discoverHref, parseDiscover } from '@/lib/explore/params'
import { PLATFORM_IDS, PLATFORM_LABELS } from '@/lib/explore/types'

export const metadata: Metadata = { title: 'Discover' }

export default function DiscoverPage({ searchParams }: PageProps<'/dashboard/discover'>) {
  return (
    <div className="space-y-6">
      <div>
        <PageTitle>Discover</PageTitle>
        <p className="mt-1 text-sm text-muted">See what’s trending on each platform, and pick up your saved posts and recent searches.</p>
      </div>
      <Suspense fallback={<PostGridSkeleton />}>
        <DiscoverLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function DiscoverLoader({ searchParams }: { searchParams: PageProps<'/dashboard/discover'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const state = parseDiscover(await searchParams)
  const key = discoverHref(state)

  return (
    <>
      <LinkTabs
        label="Discover"
        tabs={[
          { href: discoverHref({ tab: 'trending' }), label: 'Trending', active: state.tab === 'trending' },
          { href: discoverHref({ tab: 'saved' }), label: 'Saved', active: state.tab === 'saved' },
          { href: discoverHref({ tab: 'recent' }), label: 'Recent', active: state.tab === 'recent' },
        ]}
      />

      {state.tab === 'trending' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <LinkTabs
              label="Platform"
              tabs={PLATFORM_IDS.map((p) => ({
                href: discoverHref({ ...state, platform: p, source: undefined, tab: 'trending' }),
                active: state.platform === p,
                label: <PlatformTab platform={p} name={PLATFORM_LABELS[p]} active={state.platform === p} />,
              }))}
            />
            {HAS_REGION[state.platform] && (
              <FilterSelect label="Country" value={state.region} options={REGIONS.map(([code, name]) => ({ value: code, label: name, href: discoverHref({ ...state, region: code }) }))} />
            )}
            {state.platform === 'twitter' && (
              <Suspense fallback={null}>
                <PlacePicker state={state} />
              </Suspense>
            )}
          </div>
          {DISCOVER_SOURCES[state.platform].length > 1 && (
            <LinkChips
              label={`${PLATFORM_LABELS[state.platform]} feeds`}
              chips={DISCOVER_SOURCES[state.platform].map((s) => ({ href: discoverHref({ ...state, source: s.id }), label: s.label, active: state.source === s.id }))}
            />
          )}
          <Suspense key={key} fallback={<PostGridSkeleton />}>
            <FeedView email={session.email} state={state} />
          </Suspense>
        </>
      )}
      {state.tab === 'saved' && <SavedTab email={session.email} />}
      {state.tab === 'recent' && <RecentTab email={session.email} />}
    </>
  )
}

async function PlacePicker({ state }: { state: ReturnType<typeof parseDiscover> }) {
  const places = await loadTrendPlaces()
  return <FilterSelect label="Place" value={state.place} options={places.map((p) => ({ value: String(p.woeid), label: p.label, href: discoverHref({ ...state, place: String(p.woeid) }) }))} />
}
