import { Download02Icon } from '@hugeicons/core-free-icons'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { RecentDownloads } from '@/components/discover/library-tabs'
import { LinkForm } from '@/components/downloads/link-form'
import { MediaResult } from '@/components/downloads/media-result'
import { EmptyState } from '@/components/overview/panel'
import { PageTitle } from '@/components/page-title'
import { ErrorNote } from '@/components/ui/error-note'
import { getSession } from '@/lib/auth/session'
import { getMedia } from '@/lib/explore/media'
import { recordDownloadLookup } from '@/lib/library'
import { getPublishTargets } from '@/lib/publish/targets'
import { safeHref } from '@/lib/safe'

export const metadata: Metadata = { title: 'Downloads' }

export default function DownloadsPage({ searchParams }: PageProps<'/dashboard/downloads'>) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <PageTitle>Downloads</PageTitle>
        <p className="mt-1 text-sm text-muted">Paste a link to a video or post from TikTok, YouTube, X, Instagram or Threads.</p>
      </div>
      <Suspense fallback={<div className="h-12 animate-pulse rounded-lg bg-surface" />}>
        <DownloadsLoader searchParams={searchParams} />
      </Suspense>
      <p className="text-sm text-muted">Only download content you have the right to use. It belongs to its creators.</p>
    </div>
  )
}

async function DownloadsLoader({ searchParams }: { searchParams: PageProps<'/dashboard/downloads'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const raw = (await searchParams).url
  const url = safeHref(Array.isArray(raw) ? raw[0] : raw)

  return (
    <>
      <LinkForm key={url ?? ''} initial={url ?? ''} />
      <div aria-live="polite">
        {url ? (
          <Suspense key={url} fallback={<div className="h-64 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Finding media" />}>
            <MediaLoader email={session.email} url={url} />
          </Suspense>
        ) : (
          <div className="space-y-6">
            <EmptyState icon={Download02Icon} title="Nothing yet" body="Your files will show up here." />
            <RecentDownloads email={session.email} />
          </div>
        )}
      </div>
    </>
  )
}

async function MediaLoader({ email, url }: { email: string; url: string }) {
  const [result, targets] = await Promise.all([getMedia(email, url), getPublishTargets(email).catch(() => ({ canPost: false, accounts: [] }))])
  if (!result.ok) return <ErrorNote message={result.error} />
  // remembered for the Recent list; a failure here must never hide the files
  await recordDownloadLookup(email, { url, platform: result.media.platform, title: result.media.post.title, thumbnail: result.media.post.thumbnail }).catch(() => undefined)
  const accounts = targets.canPost ? targets.accounts.filter((a) => !a.needsReconnect && !a.disabled).map((a) => ({ id: a.id, platform: a.platform, name: a.name, handle: a.handle })) : []
  return <MediaResult media={result.media} accounts={accounts} source={url} />
}
