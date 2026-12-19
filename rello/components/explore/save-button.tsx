'use client'

import { Bookmark02Icon, BookmarkCheck02Icon } from '@hugeicons/core-free-icons'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Icon } from '@/components/ui/icon'
import { setSaved } from '@/lib/explore/actions'
import type { Post } from '@/lib/explore/types'

/** Bookmark a post. Optimistic: it flips at once and flips back (with a message) if saving failed. */
export function SaveButton({ post, saved: initial }: { post: Post; saved: boolean }) {
  const [saved, setState] = useState(initial)
  const [pending, start] = useTransition()
  if (!post.url) return null
  const url = post.url

  const toggle = () => {
    const next = !saved
    setState(next)
    start(async () => {
      const result = await setSaved(
        {
          url,
          platform: post.platform,
          title: post.title,
          text: post.text,
          thumbnail: post.thumbnail,
          author: post.author?.name ?? null,
          username: post.author?.username ?? null,
          avatar: post.author?.avatar ?? null,
          type: post.type,
        },
        next,
      )
      setState(result.saved)
      if (!result.ok) toast.error(result.error ?? 'Couldn’t save that.')
    })
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={saved}
      aria-label={saved ? 'Remove from saved' : 'Save'}
      title={saved ? 'Saved' : 'Save'}
      className={`inline-flex min-h-11 w-11 items-center justify-center rounded-md transition-colors sm:min-h-8 sm:w-8 ${
        saved ? 'bg-brand/15 text-brand-text' : 'bg-subtle text-muted hover:bg-strong hover:text-ink'
      }`}
    >
      <Icon icon={saved ? BookmarkCheck02Icon : Bookmark02Icon} size={16} />
    </button>
  )
}
