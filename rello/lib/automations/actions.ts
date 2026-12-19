'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { getSession } from '@/lib/auth/session'
import { UserError } from '@/lib/errors'
import { failureMessage } from '@/lib/explore/gateway'
import { takeWriteTurn } from '@/lib/rate-limit'
import { describeZernioError, withZernio, type ProblemKind, type Zernio } from '@/lib/zernio/api'
import { listConnectedAccounts } from '@/lib/zernio/accounts'
import { defaultProfileId } from '@/lib/zernio/profile'
import { loadAutomation } from './data'
import { checkAutomation, createBody, tidy, updateBody, type AutomationInput } from './rules'

/**
 * Making, changing, pausing and deleting comment-to-DM automations. Server Actions are public POST endpoints, so each
 * one checks who is asking and every value, takes the platform from Zernio's own list of this person's accounts (never
 * from the form), and answers with a short result.
 */

const ID = /^[A-Za-z0-9_-]{6,64}$/
const words = z.array(z.string().max(100)).max(50)
const shape = z.object({
  id: z.string().regex(ID).nullable(),
  accountId: z.string().regex(ID),
  name: z.string().max(200),
  trigger: z.enum(['comment', 'live_comment', 'story_reply', 'story_mention']),
  postId: z.string().max(300).regex(/^[\w:.,()@|-]+$/).nullable(),
  postTitle: z.string().max(300).nullable(),
  anyComment: z.boolean(),
  keywords: words,
  matchMode: z.enum(['exact', 'contains', 'word']),
  typoTolerance: z.boolean(),
  excludeKeywords: words,
  dmMessage: z.string().max(3000),
  buttons: z.array(z.object({ title: z.string().max(100), url: z.string().max(1000) })).max(10),
  commentReply: z.string().max(3000),
  delaySeconds: z.number().int().min(0).max(86_400),
  repeat: z.enum(['once', 'every_comment']),
  cooldownHours: z.number().int().min(0).max(100_000),
  active: z.boolean(),
})

export type SaveResult = { ok: true; id: string | null; warnings: string[] } | { ok: false; error: string }

/** Creates the automation, or (with an `id`) changes the one that exists. */
export async function saveAutomation(value: unknown): Promise<SaveResult> {
  try {
    const session = await getSession()
    if (!session) return { ok: false, error: 'Sign in again to continue.' }
    const parsed = shape.safeParse(value)
    if (!parsed.success) return { ok: false, error: 'Something in the form isn’t valid. Reload the page and try again.' }
    takeWriteTurn(session.email)
    const form = parsed.data

    return await withZernio(
      session.email,
      'automations',
      async (zernio): Promise<SaveResult> => {
        // what is being changed decides the platform, the account and the trigger, never the form
        const existing = form.id ? await loadAutomation(zernio, form.id) : null
        if (form.id && !existing) throw new UserError('That automation no longer exists.')
        let platform: string
        let accountId: string
        if (existing) {
          platform = existing.platform
          accountId = existing.accountId
        } else {
          const { accounts } = await listConnectedAccounts(zernio)
          const account = accounts.find((a) => a.id === form.accountId)
          if (!account) throw new UserError('That account isn’t connected any more. Pick another.')
          if (account.needsReconnect || account.disabled) throw new UserError('Reconnect that account in Accounts first.')
          platform = account.platform
          accountId = account.id
        }
        const input: AutomationInput = tidy({
          ...form,
          accountId,
          platform,
          trigger: existing ? existing.trigger : form.trigger,
          keepTarget: existing?.pendingPost === true,
          keepDmExtras: existing?.dmExtras === true,
        })
        const problem = checkAutomation(input)
        if (problem) throw new UserError(problem)

        if (existing) {
          await zernio.commentautomations.updateCommentAutomation({ path: { automationId: existing.id }, body: updateBody(input) })
          return { ok: true, id: existing.id, warnings: [] }
        }
        const profileId = await defaultProfileId(zernio)
        const res = (await zernio.commentautomations.createCommentAutomation({ body: createBody(input, profileId) })).data as
          | { automation?: { id?: unknown }; warnings?: unknown }
          | undefined
        const id = typeof res?.automation?.id === 'string' && ID.test(res.automation.id) ? res.automation.id : null
        const warnings = (Array.isArray(res?.warnings) ? res.warnings : []).flatMap((w) => (typeof w === 'string' ? [w.slice(0, 300)] : [])).slice(0, 3)
        return { ok: true, id, warnings }
      },
      true,
    )
  } catch (error) {
    return { ok: false, error: failureMessage(error) }
  }
}

// ---------------------------------------------------------------- forms that end in a redirect (they work without JavaScript)

const home = (query: string) => `/dashboard/automations?${query}`

async function who(): Promise<string> {
  const session = await getSession()
  if (!session) redirect('/signup')
  return session.email
}

async function change(formData: FormData, ok: string, run: (zernio: Zernio, id: string) => Promise<unknown>): Promise<never> {
  const email = await who()
  const id = z.string().regex(ID).safeParse(formData.get('automation'))
  if (!id.success) redirect(home('problem=failed'))
  let problem: ProblemKind | undefined
  try {
    takeWriteTurn(email)
    await withZernio(email, 'automations', (zernio) => run(zernio, id.data), true)
  } catch (error) {
    problem = describeZernioError(error).kind
  }
  redirect(home(problem ? `problem=${problem}` : `done=${ok}`))
}

/** Pauses (`active=0`) or resumes (`active=1`) an automation. */
export async function setAutomationActive(formData: FormData): Promise<void> {
  const on = formData.get('active') === '1'
  await change(formData, on ? 'resumed' : 'paused', (zernio, id) => zernio.commentautomations.updateCommentAutomation({ path: { automationId: id }, body: { isActive: on } }))
}

export async function deleteAutomation(formData: FormData): Promise<void> {
  await change(formData, 'deleted', (zernio, id) => zernio.commentautomations.deleteCommentAutomation({ path: { automationId: id } }))
}
