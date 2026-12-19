import 'server-only'
import { z } from 'zod'
import { UserError } from '@/lib/errors'
import { fetchMedia } from '@/lib/explore/media'
import { uploadDownloadToZernio } from '@/lib/publish/upload'
import { withZernio } from '@/lib/zernio/api'
import { listConnectedAccounts } from '@/lib/zernio/accounts'
import { platformInfo } from '@/lib/zernio/platforms'
import { defaultProfileId } from '@/lib/zernio/profile'

/**
 * Compose's "send": makes (or edits) one post on one or more of the person's accounts. Everything is checked here,
 * not just in the form: who owns the accounts, that the rights box was ticked for a downloaded file, that each
 * platform gets what it needs, and that the time is really in the future.
 */

const id = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/)
const https = z.string().max(2048).refine((u) => u.startsWith('https://'), 'must be https')

export const composeInput = z.object({
  caption: z.string().max(20_000),
  accountIds: z.array(id).min(1).max(15),
  /** a different text for one account (a shorter one for X, say) */
  custom: z.record(id, z.string().max(20_000)).default({}),
  /** files already in Zernio's storage (uploaded from the browser) */
  media: z.array(z.object({ url: https, type: z.enum(['image', 'video']) })).max(10).default([]),
  /** a downloaded post's file, fetched and uploaded on the server (needs the rights confirmation) */
  source: z.object({ url: z.string().min(1).max(2048), item: z.number().int().min(0).max(99), quality: z.string().max(50).optional(), rightsConfirmed: z.boolean() }).optional(),
  when: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('now') }),
    z.object({ mode: z.literal('draft') }),
    z.object({ mode: z.literal('queue') }),
    z.object({ mode: z.literal('schedule'), at: z.iso.datetime({ offset: true }), timezone: z.string().max(64).optional() }),
  ]),
  tiktok: z.object({ privacyLevel: z.string().min(1).max(40), allowComment: z.boolean(), allowDuet: z.boolean(), allowStitch: z.boolean(), consent: z.boolean() }).optional(),
  youtube: z.object({ title: z.string().trim().min(1).max(100), visibility: z.enum(['public', 'unlisted', 'private']), madeForKids: z.boolean() }).optional(),
  idempotencyKey: z.string().min(8).max(100),
  /** set to change a draft, scheduled or failed post instead of making a new one */
  editId: id.optional(),
})
export type ComposeInput = z.infer<typeof composeInput>

export type ComposeResult = {
  postId: string | null
  status: 'published' | 'scheduled' | 'queued' | 'draft' | 'processing'
  scheduledFor?: string
  warnings: string[]
}

const validZone = (zone: string | undefined): string | undefined => {
  if (!zone) return undefined
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return zone
  } catch {
    return undefined
  }
}

type Sent = { post?: { _id?: string; status?: string }; warnings?: string[] }

export async function composePost(email: string, input: ComposeInput): Promise<ComposeResult> {
  if (input.source && input.source.rightsConfirmed !== true) throw new UserError('Confirm that you own this content or have permission to repost it.')

  let scheduledFor: string | undefined
  if (input.when.mode === 'schedule') {
    const at = new Date(input.when.at)
    if (Number.isNaN(at.getTime())) throw new UserError('That date isn’t valid.')
    if (at.getTime() < Date.now() + 60_000) throw new UserError('Pick a time at least a minute from now, or publish now.')
    scheduledFor = input.when.at
  }
  if (input.editId && input.when.mode === 'queue') throw new UserError('Pick a time for this post, or save it as a draft.')

  // the accounts must be this person's own, connected and working
  const wanted = [...new Set(input.accountIds)]
  const { accounts } = await withZernio(email, 'accounts', listConnectedAccounts)
  const chosen = wanted.map((accountId) => accounts.find((a) => a.id === accountId))
  if (chosen.some((a) => !a || a.needsReconnect || a.disabled)) throw new UserError('One of those accounts isn’t available. Refresh and pick again.')
  const targets = chosen.filter((a): a is NonNullable<typeof a> => !!a)

  // platform settings that a platform insists on
  const tiktok = input.tiktok
  if (targets.some((a) => a.platform === 'tiktok') && (!tiktok || !tiktok.consent)) {
    throw new UserError('For TikTok, choose who can see the post and confirm TikTok’s posting terms.')
  }
  if (targets.some((a) => a.platform === 'youtube') && !input.youtube) throw new UserError('For YouTube, add a title and say whether the video is made for kids.')

  // the files: the ones from the browser, then (if any) the downloaded post's
  const media: { type: 'image' | 'video'; url: string }[] = []
  if (input.source) {
    const found = await fetchMedia(email, input.source.url)
    const item = found.items.find((i) => i.index === input.source!.item)
    if (!item || item.kind === 'audio') throw new UserError('That file can’t be posted.')
    const quality = item.qualities.find((q) => q.id === input.source!.quality) ?? item.qualities.find((q) => q.id === item.default_quality) ?? item.qualities[0]
    const uploaded = await uploadDownloadToZernio(email, quality?.download_url ?? item.download_url, item.kind === 'image' ? 'image' : 'video')
    media.push({ type: uploaded.type, url: uploaded.publicUrl })
  }
  media.push(...input.media)

  const caption = input.caption.trim()
  if (!caption && media.length === 0) throw new UserError('Write something, or add a picture or video.')
  for (const a of targets) {
    const info = platformInfo(a.platform)
    if (info?.needsMedia && media.length === 0) throw new UserError(`${info.label} needs a picture or video.`)
    const text = (input.custom[a.id] ?? caption).trim()
    if (info && text.length > info.limit) throw new UserError(`${info.label} allows ${info.limit.toLocaleString('en')} characters; this is ${text.length.toLocaleString('en')}.`)
  }

  const timezone = input.when.mode === 'schedule' ? validZone(input.when.timezone) : undefined
  const imagesOnly = media.length > 0 && media.every((m) => m.type === 'image')

  const sent = await withZernio(
    email,
    'posts',
    async (zernio): Promise<Sent | undefined> => {
      const profileId = await defaultProfileId(zernio)
      const platforms = targets.map((a) => {
        const own = input.custom[a.id]?.trim()
        let platformSpecificData: Record<string, unknown> | undefined
        if (a.platform === 'tiktok' && tiktok) {
          platformSpecificData = {
            privacyLevel: tiktok.privacyLevel,
            allowComment: tiktok.allowComment,
            allowDuet: tiktok.allowDuet,
            allowStitch: tiktok.allowStitch,
            // the person confirmed TikTok's terms in the form (checked above)
            contentPreviewConfirmed: true,
            expressConsentGiven: true,
            mediaType: imagesOnly ? 'photo' : 'video',
          }
        }
        if (a.platform === 'youtube' && input.youtube) {
          platformSpecificData = { title: input.youtube.title, visibility: input.youtube.visibility, madeForKids: input.youtube.madeForKids }
        }
        return { platform: a.platform, accountId: a.id, ...(own ? { customContent: own } : {}), ...(platformSpecificData ? { platformSpecificData } : {}) }
      })
      const common = {
        title: caption.split('\n')[0]?.slice(0, 100) || undefined,
        content: caption,
        mediaItems: media.map((m) => ({ type: m.type, url: m.url })),
        platforms,
      }
      const timing =
        input.when.mode === 'schedule' ? { scheduledFor, timezone }
        : input.when.mode === 'draft' ? { isDraft: true }
        : input.when.mode === 'queue' ? { queuedFromProfile: profileId }
        : { publishNow: true }

      if (input.editId) {
        const res = await zernio.posts.updatePost({ path: { postId: input.editId }, body: { ...common, ...timing } as never })
        return res.data as Sent | undefined
      }
      const res = await zernio.posts.createPost({ body: { ...common, ...timing, profileId } as never, headers: { 'Idempotency-Key': input.idempotencyKey } })
      return res.data as Sent | undefined
    },
    true,
  )

  const zernioStatus = sent?.post?.status
  const status: ComposeResult['status'] =
    input.when.mode === 'draft' ? 'draft'
    : input.when.mode === 'queue' ? 'queued'
    : input.when.mode === 'schedule' ? 'scheduled'
    : zernioStatus === 'published' ? 'published'
    : 'processing'
  return { postId: sent?.post?._id ?? input.editId ?? null, status, scheduledFor, warnings: sent?.warnings ?? [] }
}
