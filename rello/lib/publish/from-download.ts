import 'server-only'
import { UserError } from '@/lib/errors'
import { fetchMedia } from '@/lib/explore/media'
import { uploadDownloadToZernio } from '@/lib/publish/upload'
import { withZernio } from '@/lib/zernio/api'
import { listConnectedAccounts } from '@/lib/zernio/accounts'
import { defaultProfileId } from '@/lib/zernio/profile'

/**
 * "Post this download": the whole thing in one server step, so there is no half-way state a caller could skip into.
 *
 * The rights confirmation is checked HERE (not just in the form): a request without it is refused before anything is
 * fetched or uploaded. Nothing about the confirmation is stored.
 */

export type PublishFromDownload = {
  url: string
  item: number
  quality?: string
  accountIds: string[]
  caption: string
  /** ISO time for later; absent = now */
  scheduledFor?: string
  timezone?: string
  rightsConfirmed: boolean
  /** one id per click of "Publish", so a double click can't post twice */
  idempotencyKey: string
}

export type PublishResult = { postId: string | null; status: 'published' | 'scheduled' | 'processing'; scheduledFor?: string; warnings: string[] }

const validZone = (zone: string | undefined): string | undefined => {
  if (!zone) return undefined
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return zone
  } catch {
    return undefined
  }
}

export async function publishFromDownload(email: string, input: PublishFromDownload): Promise<PublishResult> {
  if (input.rightsConfirmed !== true) throw new UserError('Confirm that you own this content or have permission to repost it.')
  const caption = input.caption.trim()

  // when: now, or a time that is really in the future
  let scheduledFor: string | undefined
  if (input.scheduledFor) {
    const at = new Date(input.scheduledFor)
    if (Number.isNaN(at.getTime())) throw new UserError('That date isn’t valid.')
    if (at.getTime() < Date.now() + 60_000) throw new UserError('Pick a time at least a minute from now, or publish now.')
    scheduledFor = input.scheduledFor
  }

  // the accounts must be this person's own, connected and working
  const wanted = [...new Set(input.accountIds)]
  if (wanted.length === 0) throw new UserError('Pick at least one account to post to.')
  const { accounts } = await withZernio(email, 'accounts', listConnectedAccounts)
  const chosen = wanted.map((id) => accounts.find((a) => a.id === id))
  if (chosen.some((a) => !a || a.needsReconnect || a.disabled)) throw new UserError('One of those accounts isn’t available. Refresh and pick again.')
  const targets = chosen.filter((a): a is NonNullable<typeof a> => !!a)
  if (targets.some((a) => a.platform === 'tiktok')) {
    throw new UserError('TikTok needs its own settings (who can see it, comments, duets). Use “Open in Compose” for TikTok.')
  }

  // the file: fresh links from the gateway, the chosen item and quality
  const media = await fetchMedia(email, input.url)
  const item = media.items.find((i) => i.index === input.item)
  if (!item || item.kind === 'audio') throw new UserError('That file can’t be posted.')
  const quality = item.qualities.find((q) => q.id === input.quality) ?? item.qualities.find((q) => q.id === item.default_quality) ?? item.qualities[0]
  // already absolute and checked by fetchMedia; the upload checks again that it is on the gateway's own host
  const link = quality?.download_url ?? item.download_url

  const uploaded = await uploadDownloadToZernio(email, link, item.kind === 'image' ? 'image' : 'video')

  const timezone = validZone(input.timezone)
  const created = await withZernio(
    email,
    'posts',
    async (zernio) => {
      const profileId = await defaultProfileId(zernio)
      const res = await zernio.posts.createPost({
        body: {
          title: caption.split('\n')[0]?.slice(0, 100) || undefined,
          content: caption,
          mediaItems: [{ type: uploaded.type, url: uploaded.publicUrl }],
          platforms: targets.map((a) => ({ platform: a.platform, accountId: a.id })),
          ...(scheduledFor ? { scheduledFor, timezone } : { publishNow: true }),
          profileId,
        },
        headers: { 'Idempotency-Key': input.idempotencyKey },
      })
      return res.data as { post?: { _id?: string; status?: string }; warnings?: string[] } | undefined
    },
    true,
  )

  const status = created?.post?.status
  return {
    postId: created?.post?._id ?? null,
    status: scheduledFor ? 'scheduled' : status === 'published' ? 'published' : 'processing',
    scheduledFor,
    warnings: created?.warnings ?? [],
  }
}
