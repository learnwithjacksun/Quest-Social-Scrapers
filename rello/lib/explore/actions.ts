'use server'

import { z } from 'zod'
import { getSession } from '@/lib/auth/session'
import { UserError } from '@/lib/errors'
import { creatorRef, getComments, getCreatorPosts } from '@/lib/explore/content'
import { failureMessage } from '@/lib/explore/gateway'
import { searchPlatform } from '@/lib/explore/search'
import type { Comment, Creator, Post } from '@/lib/explore/types'
import { PLATFORM_IDS } from '@/lib/explore/types'
import { clearLibrary, savedUrls, savePost, unsavePost, type Clearable } from '@/lib/library'
import { cleanQuery, safeHref } from '@/lib/safe'

/**
 * What the Explore pages do from the browser: "Load more" and the Save button. Every one checks who is asking first
 * (a Server Action is a public POST endpoint: the page it sits on being signed-in-only protects nothing), and
 * checks every value it is given.
 */

const cursor = z.string().min(1).max(2000).optional()
const platform = z.enum(PLATFORM_IDS as [string, ...string[]])

async function who(): Promise<string> {
  const session = await getSession()
  if (!session) throw new UserError('Sign in again to continue.')
  return session.email
}

export type MoreResult<T> = { ok: true; items: T[]; cursor: string | null; hasMore: boolean; saved: string[] } | { ok: false; error: string }

const postLinks = (posts: Post[]) => posts.flatMap((p) => (p.url ? [p.url] : []))

const moreSearch = z.object({
  platform,
  type: z.enum(['keyword', 'people', 'hashtag']),
  q: z.string().min(1).max(400),
  cursor,
})

/** The next page of one platform's Search results. */
export async function loadMoreSearch(input: z.input<typeof moreSearch>): Promise<MoreResult<Post | Creator>> {
  try {
    const email = await who()
    const parsed = moreSearch.safeParse(input)
    if (!parsed.success) return { ok: false, error: 'That search isn’t valid.' }
    const { type, q, cursor: next } = parsed.data
    const page = await searchPlatform(email, parsed.data.platform as Post['platform'], type, cleanQuery(q), next)
    const saved = type === 'people' ? [] : [...(await savedUrls(email, postLinks(page.items as Post[])))]
    return { ok: true, items: page.items, cursor: page.cursor, hasMore: page.hasMore, saved }
  } catch (error) {
    return { ok: false, error: failureMessage(error) }
  }
}

const moreCreator = z.object({ url: z.string().max(2048).optional(), platform: z.string().max(20).optional(), user: z.string().max(100).optional(), cursor })

/** The next page of a creator's posts. */
export async function loadMoreCreatorPosts(input: z.input<typeof moreCreator>): Promise<MoreResult<Post>> {
  try {
    const email = await who()
    const parsed = moreCreator.safeParse(input)
    const ref = parsed.success ? creatorRef(parsed.data) : null
    if (!parsed.success || !ref) return { ok: false, error: 'That profile isn’t valid.' }
    const page = await getCreatorPosts(email, ref, parsed.data.cursor)
    return { ok: true, items: page.items, cursor: page.cursor, hasMore: page.hasMore, saved: [...(await savedUrls(email, postLinks(page.items)))] }
  } catch (error) {
    return { ok: false, error: failureMessage(error) }
  }
}

const moreComments = z.object({ url: z.string().min(1).max(2048), cursor })

/** The next page of a post's comments. */
export async function loadMoreComments(input: z.input<typeof moreComments>): Promise<MoreResult<Comment>> {
  try {
    const email = await who()
    const parsed = moreComments.safeParse(input)
    const url = parsed.success ? safeHref(parsed.data.url) : undefined
    if (!parsed.success || !url) return { ok: false, error: 'That post isn’t valid.' }
    const page = await getComments(email, url, parsed.data.cursor)
    return { ok: true, items: page.items, cursor: page.cursor, hasMore: page.hasMore, saved: [] }
  } catch (error) {
    return { ok: false, error: failureMessage(error) }
  }
}

// ---- Save ----------------------------------------------------------------------------------------------

const saveInput = z.object({
  url: z.string().min(1).max(2048),
  platform: z.string().max(20),
  title: z.string().max(1000).nullable(),
  text: z.string().max(5000).nullable(),
  thumbnail: z.string().max(2048).nullable(),
  author: z.string().max(200).nullable(),
  username: z.string().max(200).nullable(),
  avatar: z.string().max(2048).nullable(),
  type: z.string().max(20),
})

/** Sets a post saved (`save: true`) or not. Says what it ended up as, so the button never lies. */
export async function setSaved(input: z.input<typeof saveInput>, save: boolean): Promise<{ ok: boolean; saved: boolean; error?: string }> {
  try {
    const email = await who()
    const parsed = saveInput.safeParse(input)
    const url = parsed.success ? safeHref(parsed.data.url) : undefined
    if (!parsed.success || !url) return { ok: false, saved: !save, error: 'That post can’t be saved.' }
    if (!save) {
      await unsavePost(email, url)
      return { ok: true, saved: false }
    }
    const done = await savePost(email, { ...parsed.data, url })
    return done ? { ok: true, saved: true } : { ok: false, saved: false, error: 'That post can’t be saved.' }
  } catch (error) {
    return { ok: false, saved: !save, error: failureMessage(error) }
  }
}

/** Settings: forget saved posts, searches and/or downloads. */
export async function clearMyLibrary(what: Clearable[]): Promise<{ ok: boolean; error?: string }> {
  try {
    const email = await who()
    const wanted = what.filter((w): w is Clearable => w === 'saved' || w === 'searches' || w === 'downloads')
    await clearLibrary(email, wanted)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: failureMessage(error) }
  }
}
