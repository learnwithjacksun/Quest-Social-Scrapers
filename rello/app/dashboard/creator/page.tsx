import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { CreatorDetail } from '@/components/content/creator-detail'
import { PageTitle } from '@/components/page-title'
import { ErrorNote } from '@/components/ui/error-note'
import { getSession } from '@/lib/auth/session'
import { UserError } from '@/lib/errors'
import { creatorRef, getCreator, getCreatorPosts } from '@/lib/explore/content'
import { failureMessage } from '@/lib/explore/gateway'
import { savedUrls } from '@/lib/library'
import { getPublishTargets } from '@/lib/publish/targets'

export const metadata: Metadata = { title: 'Creator' }

export default function CreatorPage({ searchParams }: PageProps<'/dashboard/creator'>) {
  return (
    <div className="space-y-6">
      <PageTitle>Creator</PageTitle>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading the profile" />}>
        <CreatorLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function CreatorLoader({ searchParams }: { searchParams: PageProps<'/dashboard/creator'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const sp = await searchParams
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
  const ref = creatorRef({ url: one(sp.url), platform: one(sp.platform), user: one(sp.user) })
  if (!ref) redirect('/dashboard/search')

  const email = session.email
  const [creator, posts, targets] = await Promise.all([
    getCreator(email, ref).then((c) => ({ ok: true as const, c }), (e: unknown) => ({ ok: false as const, error: e instanceof UserError ? e.message : failureMessage(e) })),
    getCreatorPosts(email, ref).then((page) => ({ page, error: undefined }), (e: unknown) => ({ page: null, error: failureMessage(e) })),
    getPublishTargets(email).catch(() => ({ canPost: false })),
  ])
  if (!creator.ok) return <ErrorNote message={creator.error} />
  const saved = posts.page ? await savedUrls(email, posts.page.items.flatMap((p) => (p.url ? [p.url] : []))).catch(() => new Set<string>()) : new Set<string>()

  return (
    <CreatorDetail
      creator={creator.c}
      posts={posts.page}
      postsError={posts.error}
      source={{ kind: 'creator', ...('url' in ref ? { url: ref.url } : { platform: ref.platform, user: ref.user }) }}
      canPost={targets.canPost}
      saved={saved}
    />
  )
}
