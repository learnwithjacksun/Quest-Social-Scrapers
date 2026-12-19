import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { PostDetail } from '@/components/content/post-detail'
import { PageTitle } from '@/components/page-title'
import { ErrorNote } from '@/components/ui/error-note'
import { getSession } from '@/lib/auth/session'
import { UserError } from '@/lib/errors'
import { getComments, getPost } from '@/lib/explore/content'
import { failureMessage } from '@/lib/explore/gateway'
import { savedUrls } from '@/lib/library'
import { getPublishTargets } from '@/lib/publish/targets'
import { safeHref } from '@/lib/safe'

export const metadata: Metadata = { title: 'Post' }

export default function ContentPage({ searchParams }: PageProps<'/dashboard/content'>) {
  return (
    <div className="space-y-6">
      <PageTitle>Post</PageTitle>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading the post" />}>
        <ContentLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function ContentLoader({ searchParams }: { searchParams: PageProps<'/dashboard/content'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const raw = (await searchParams).url
  const url = safeHref(Array.isArray(raw) ? raw[0] : raw)
  if (!url) redirect('/dashboard/search')

  const email = session.email
  // the post, its comments and the "can I post" lookup are independent: ask for them together
  const [post, comments, targets] = await Promise.all([
    getPost(email, url).then((p) => ({ ok: true as const, p }), (e: unknown) => ({ ok: false as const, error: e instanceof UserError ? e.message : failureMessage(e) })),
    getComments(email, url).then((page) => ({ page, error: undefined }), (e: unknown) => ({ page: null, error: failureMessage(e) })),
    getPublishTargets(email).catch(() => ({ canPost: false })),
  ])
  if (!post.ok) return <ErrorNote message={post.error} />
  const saved = post.p.url ? (await savedUrls(email, [post.p.url]).catch(() => new Set<string>())).has(post.p.url) : false

  return <PostDetail post={post.p} canPost={targets.canPost} saved={saved} comments={comments.page} commentsError={comments.error} />
}
