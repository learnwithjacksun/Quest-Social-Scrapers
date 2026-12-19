import { File01Icon } from '@hugeicons/core-free-icons'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { LinkTabs } from '@/components/explore/tabs'
import { EmptyState } from '@/components/overview/panel'
import { PageTitle } from '@/components/page-title'
import { PostItem } from '@/components/posts/post-item'
import { buttonClass } from '@/components/ui/button-styles'
import { ZernioProblemView } from '@/components/zernio/gate'
import { first, QueryNotice } from '@/components/zernio/notice'
import { getSession } from '@/lib/auth/session'
import { listPostRows, STATUS_TABS, type StatusTab } from '@/lib/posts/data'
import { loadZernio } from '@/lib/zernio/api'

export const metadata: Metadata = { title: 'Posts' }

export default function PostsPage({ searchParams }: PageProps<'/dashboard/posts'>) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <PageTitle>Posts</PageTitle>
          <p className="mt-1 text-sm text-muted">Everything you have written, scheduled or published through Zernio.</p>
        </div>
        <Link href="/dashboard/compose" className={buttonClass('secondary', 'md')}>New post</Link>
      </div>
      <Suspense fallback={<div className="h-48 animate-pulse rounded-lg bg-surface" aria-busy="true" aria-label="Loading" />}>
        <PostsLoader searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

const DONE = { deleted: 'Post deleted.', retried: 'Trying that post again.', unpublished: 'Post taken down.' }

async function PostsLoader({ searchParams }: { searchParams: PageProps<'/dashboard/posts'>['searchParams'] }) {
  const session = await getSession()
  if (!session) redirect('/signup')
  const query = await searchParams
  const tab: StatusTab = STATUS_TABS.find((t) => t.id === first(query.status))?.id ?? 'all'
  const page = Math.max(1, Math.min(500, Number.parseInt(first(query.page) ?? '1', 10) || 1))
  const status = STATUS_TABS.find((t) => t.id === tab)?.status

  const href = (t: StatusTab, p = 1) => `/dashboard/posts?${new URLSearchParams({ ...(t !== 'all' ? { status: t } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`.replace(/\?$/, '')
  const tabs = (
    <LinkTabs label="Post status" tabs={STATUS_TABS.map((t) => ({ href: href(t.id), label: t.label, active: t.id === tab }))} />
  )

  const loaded = await loadZernio(session.email, 'posts', (zernio) => listPostRows(zernio, { status, page }))
  if (loaded.state === 'blocked') return <ZernioProblemView problem={loaded.problem} what="show and schedule your posts" />
  const { posts, pages, total } = loaded.data

  return (
    <>
      <QueryNotice query={query} done={DONE} />
      {tabs}
      {posts.length === 0 ? (
        <EmptyState icon={File01Icon} title={tab === 'all' ? 'No posts yet' : `No ${STATUS_TABS.find((t) => t.id === tab)?.label.toLowerCase()} posts`} body="Posts you write in Rello (or in Zernio) show up here.">
          <Link href="/dashboard/compose" className={buttonClass('primary', 'sm', 'mt-2')}>Write a post</Link>
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {posts.map((p) => <PostItem key={p.id} post={p} />)}
        </div>
      )}
      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm">
          {page > 1 ? <Link href={href(tab, page - 1)} className={buttonClass('secondary', 'sm')}>Newer</Link> : <span />}
          <span className="text-muted">Page {page} of {pages} · {total} posts</span>
          {page < pages ? <Link href={href(tab, page + 1)} className={buttonClass('secondary', 'sm')}>Older</Link> : <span />}
        </nav>
      )}
    </>
  )
}
