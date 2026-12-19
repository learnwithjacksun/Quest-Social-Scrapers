import { ArrowLeft01Icon } from '@hugeicons/core-free-icons'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { PageTitle } from '@/components/page-title'
import { Icon } from '@/components/ui/icon'
import { ZernioProblemView } from '@/components/zernio/gate'
import { QueryNotice } from '@/components/zernio/notice'
import { getSession } from '@/lib/auth/session'
import { PostView } from '@/components/posts/post-view'
import { loadPostMetrics, loadPostRow } from '@/lib/posts/data'
import { loadZernio, section, withZernio } from '@/lib/zernio/api'

export const metadata: Metadata = { title: 'Post' }

export default function PostPage({ params, searchParams }: PageProps<'/dashboard/posts/[id]'>) {
  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/posts" className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
          <Icon icon={ArrowLeft01Icon} size={16} />
          Posts
        </Link>
        <PageTitle>Post</PageTitle>
      </div>
      <Suspense fallback={<div className="h-48 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <PostLoader params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

const DONE = { retried: 'Trying that post again.', unpublished: 'Post taken down.' }

async function PostLoader({ params, searchParams }: { params: PageProps<'/dashboard/posts/[id]'>['params']; searchParams: PageProps<'/dashboard/posts/[id]'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const { id } = await params
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) notFound()
  const query = await searchParams

  const loaded = await loadZernio(session.email, 'posts', (zernio) => loadPostRow(zernio, id))
  if (loaded.state === 'blocked') return <ZernioProblemView problem={loaded.problem} what="show your posts" />
  const post = loaded.data
  if (!post) notFound()

  // per-post numbers need Zernio's analytics add-on: their absence never hides the post
  const numbers =
    post.status === 'published' || post.status === 'partial'
      ? await section(() => withZernio(session.email, 'analytics', (zernio) => loadPostMetrics(zernio, id)))
      : null

  return (
    <>
      <QueryNotice query={query} done={DONE} />
      <PostView post={post} numbers={numbers} />
    </>
  )
}
