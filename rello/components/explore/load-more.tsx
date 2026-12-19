'use client'

import { useState, useTransition } from 'react'
import { CreatorCard } from '@/components/explore/creator-card'
import { CREATOR_GRID, POST_GRID } from '@/components/explore/grid'
import { PostCard } from '@/components/explore/post-card'
import { Button } from '@/components/ui/button'
import { ErrorNote } from '@/components/ui/error-note'
import { loadMoreComments, loadMoreCreatorPosts, loadMoreSearch, type MoreResult } from '@/lib/explore/actions'
import type { Comment, Creator, Post } from '@/lib/explore/types'
import { CommentRow } from '@/components/explore/comment-row'

/**
 * "Load more" under a list. It asks Rello's server for the next page (never the scraper: the key stays on the server),
 * appends it, and hides itself on the last page. A failure is shown in place and can be retried.
 */

type State<T> = { items: T[]; cursor: string | null; hasMore: boolean; saved: Set<string>; error?: string }

function useMore<T>(initialCursor: string, fetchPage: (cursor: string) => Promise<MoreResult<T>>) {
  const [state, setState] = useState<State<T>>({ items: [], cursor: initialCursor, hasMore: true, saved: new Set() })
  const [pending, start] = useTransition()
  const load = () => {
    if (!state.cursor) return
    const cursor = state.cursor
    start(async () => {
      const result = await fetchPage(cursor)
      setState((prev) =>
        result.ok
          ? { items: [...prev.items, ...result.items], cursor: result.cursor, hasMore: result.hasMore && result.cursor !== null, saved: new Set([...prev.saved, ...result.saved]) }
          : { ...prev, error: result.error },
      )
    })
  }
  return { state, pending, load }
}

function Footer({ hasMore, pending, error, onClick }: { hasMore: boolean; pending: boolean; error?: string; onClick: () => void }) {
  return (
    <div className="mt-4 space-y-2">
      {error && <ErrorNote message={error} />}
      {hasMore && (
        <div className="flex justify-center">
          <Button variant="secondary" busy={pending} onClick={onClick}>
            {error ? 'Try again' : 'Load more'}
          </Button>
        </div>
      )}
    </div>
  )
}

export type PostSource =
  | { kind: 'search'; platform: Post['platform']; type: 'keyword' | 'hashtag'; q: string }
  | { kind: 'creator'; url?: string; platform?: string; user?: string }

export function MorePosts({ source, cursor, canPost }: { source: PostSource; cursor: string; canPost: boolean }) {
  const { state, pending, load } = useMore<Post>(cursor, (next) =>
    source.kind === 'search'
      ? (loadMoreSearch({ platform: source.platform, type: source.type, q: source.q, cursor: next }) as Promise<MoreResult<Post>>)
      : loadMoreCreatorPosts({ url: source.url, platform: source.platform, user: source.user, cursor: next }),
  )
  return (
    <>
      {state.items.length > 0 && (
        <div className={`${POST_GRID} mt-4`}>
          {state.items.map((post, i) => (
            <PostCard key={`${post.url ?? post.id ?? i}-${i}`} post={post} canPost={canPost} saved={!!post.url && state.saved.has(post.url)} />
          ))}
        </div>
      )}
      <Footer hasMore={state.hasMore} pending={pending} error={state.error} onClick={load} />
    </>
  )
}

export function MorePeople({ platform, type, q, cursor }: { platform: Post['platform']; type: 'people'; q: string; cursor: string }) {
  const { state, pending, load } = useMore<Creator>(cursor, (next) => loadMoreSearch({ platform, type, q, cursor: next }) as Promise<MoreResult<Creator>>)
  return (
    <>
      {state.items.length > 0 && (
        <div className={`${CREATOR_GRID} mt-3`}>
          {state.items.map((creator, i) => (
            <CreatorCard key={`${creator.id ?? creator.username ?? i}-${i}`} creator={creator} />
          ))}
        </div>
      )}
      <Footer hasMore={state.hasMore} pending={pending} error={state.error} onClick={load} />
    </>
  )
}

export function MoreComments({ url, cursor }: { url: string; cursor: string }) {
  const { state, pending, load } = useMore<Comment>(cursor, (next) => loadMoreComments({ url, cursor: next }))
  return (
    <>
      {state.items.length > 0 && (
        <ul className="mt-3 divide-y divide-strong/60">
          {state.items.map((comment, i) => (
            <CommentRow key={`${comment.id ?? i}-${i}`} comment={comment} />
          ))}
        </ul>
      )}
      <Footer hasMore={state.hasMore} pending={pending} error={state.error} onClick={load} />
    </>
  )
}
