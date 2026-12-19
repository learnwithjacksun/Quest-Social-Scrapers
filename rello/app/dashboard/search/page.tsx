import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { PostGridSkeleton, WizardSkeleton } from '@/components/explore/states'
import { PageTitle } from '@/components/page-title'
import { SearchResults } from '@/components/search/results'
import { SearchWizard } from '@/components/search/search-wizard'
import { getSession } from '@/lib/auth/session'
import { isRunnable, parseSearch, searchHref } from '@/lib/explore/params'

export const metadata: Metadata = { title: 'Search' }

export default function SearchPage({ searchParams }: PageProps<'/dashboard/search'>) {
  return (
    <div className="space-y-6">
      <div>
        <PageTitle>Search</PageTitle>
        <p className="mt-1 text-sm text-muted">Find posts, creators and topics on TikTok, YouTube, Instagram, Threads and X, without opening them.</p>
      </div>
      <Suspense fallback={<WizardSkeleton />}>
        <SearchLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

// The address bar is the state, and it (like the session) is only known at request time: read both inside Suspense.
async function SearchLoader({ searchParams }: { searchParams: PageProps<'/dashboard/search'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const state = parseSearch(await searchParams)
  const key = searchHref(state)

  return (
    <>
      {/* remounted for every address, so its steps always match what is in the bar (also on Back) */}
      <SearchWizard key={key} initial={state} />
      {isRunnable(state) && (
        <Suspense key={key} fallback={<PostGridSkeleton />}>
          <SearchResults email={session.email} platforms={state.platforms} type={state.type} q={state.q} />
        </Suspense>
      )}
    </>
  )
}
