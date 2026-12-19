'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { getSession } from '@/lib/auth/session'
import { describeZernioError, withZernio, type ProblemKind } from '@/lib/zernio/api'

/**
 * What a person can do to a post they already made: delete it, try a failed one again, take a published one down.
 * Forms that end in a redirect (they work without JavaScript): the page they return to says what happened through a
 * short code in the address, never free text.
 */

const postId = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/)
const platform = z.string().regex(/^[a-z]{2,20}$/)

async function who(): Promise<string> {
  const session = await getSession()
  if (!session) redirect('/signup')
  return session.email
}

const home = (query: string) => `/dashboard/posts?${query}`
const detail = (id: string, query: string) => `/dashboard/posts/${id}?${query}`

/** Where to go after: the list (a deleted post has no page), or back to the post. */
function after(id: string, from: FormDataEntryValue | null, ok: string, problem?: ProblemKind) {
  if (problem) return from === 'detail' ? detail(id, `problem=${problem}`) : home(`problem=${problem}`)
  return from === 'detail' && ok !== 'deleted' ? detail(id, `done=${ok}`) : home(`done=${ok}`)
}

export async function deletePost(formData: FormData): Promise<void> {
  const email = await who()
  const id = postId.safeParse(formData.get('post'))
  if (!id.success) redirect(home('problem=failed'))
  let problem: ProblemKind | undefined
  try {
    await withZernio(email, 'posts', (zernio) => zernio.posts.deletePost({ path: { postId: id.data } }), true)
  } catch (error) {
    problem = describeZernioError(error).kind
  }
  redirect(after(id.data, formData.get('from'), 'deleted', problem))
}

export async function retryPost(formData: FormData): Promise<void> {
  const email = await who()
  const id = postId.safeParse(formData.get('post'))
  if (!id.success) redirect(home('problem=failed'))
  let problem: ProblemKind | undefined
  try {
    await withZernio(email, 'posts', (zernio) => zernio.posts.retryPost({ path: { postId: id.data } }), true)
  } catch (error) {
    problem = describeZernioError(error).kind
  }
  redirect(after(id.data, formData.get('from'), 'retried', problem))
}

/** Takes one platform's copy of a published post down (Zernio supports this on some platforms only). */
export async function unpublishPost(formData: FormData): Promise<void> {
  const email = await who()
  const id = postId.safeParse(formData.get('post'))
  const on = platform.safeParse(formData.get('platform'))
  const account = postId.safeParse(formData.get('account'))
  if (!id.success || !on.success) redirect(home('problem=failed'))
  let problem: ProblemKind | undefined
  try {
    await withZernio(
      email,
      'posts',
      (zernio) => zernio.posts.unpublishPost({ path: { postId: id.data }, body: { platform: on.data as 'threads', ...(account.success ? { accountId: account.data } : {}) } }),
      true,
    )
  } catch (error) {
    problem = describeZernioError(error).kind
  }
  redirect(after(id.data, 'detail', 'unpublished', problem))
}
