import 'server-only'
import { UserError } from '@/lib/errors'
import { gw } from '@/lib/explore/gateway'
import { unifiedComment, unifiedCreator, unifiedPost } from '@/lib/explore/normalize/posts'
import { cursorOf, hasMore, mapList, obj } from '@/lib/explore/normalize/util'
import type { Comment, Creator, Page, PlatformId, Post } from '@/lib/explore/types'
import { platformFrom } from '@/lib/explore/types'
import { cleanHandle, safeHref } from '@/lib/safe'

/** One post, one creator, their posts and a post's comments: the pages you reach from a card. */

/** What identifies a creator: a link, or a platform and a username. Validated, so it can go straight into a gateway call. */
export type CreatorRef = { url: string } | { platform: PlatformId; user: string }

export function creatorRef(params: { url?: unknown; platform?: unknown; user?: unknown }): CreatorRef | null {
  const url = safeHref(params.url)
  if (url) return { url }
  const platform = platformFrom(params.platform)
  const user = typeof params.user === 'string' ? cleanHandle(params.user) : ''
  return platform && user ? { platform, user: platform === 'youtube' && !/^UC[\w-]{20,}$/.test(user) ? `@${user}` : user } : null
}

const refParams = (ref: CreatorRef) => ('url' in ref ? { url: ref.url } : { platform: ref.platform, user: ref.user })

export async function getPost(who: string, url: string): Promise<Post> {
  const post = unifiedPost(await gw(who, '/v1/posts', { url }))
  if (!post) throw new UserError('That post couldn’t be read.')
  return post
}

export async function getComments(who: string, url: string, cursor?: string): Promise<Page<Comment>> {
  const raw = await gw(who, '/v1/posts/comments', { url, cursor })
  const platform = platformFrom(obj(raw).platform) ?? undefined
  return { items: mapList(obj(raw).items, (c) => unifiedComment(c, platform)), cursor: cursorOf(raw), hasMore: hasMore(raw) }
}

export async function getCreator(who: string, ref: CreatorRef): Promise<Creator> {
  const creator = unifiedCreator(await gw(who, '/v1/profiles', refParams(ref)))
  if (!creator) throw new UserError('That profile couldn’t be read.')
  return creator
}

export async function getCreatorPosts(who: string, ref: CreatorRef, cursor?: string): Promise<Page<Post>> {
  const raw = await gw(who, '/v1/users/posts', { ...refParams(ref), cursor })
  const platform = platformFrom(obj(raw).platform) ?? undefined
  return { items: mapList(obj(raw).items, (p) => unifiedPost(p, platform)), cursor: cursorOf(raw), hasMore: hasMore(raw) }
}
