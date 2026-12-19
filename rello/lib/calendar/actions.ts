'use server'

import { z } from 'zod'
import { getSession } from '@/lib/auth/session'
import { failureMessage } from '@/lib/explore/gateway'
import { withZernio } from '@/lib/zernio/api'
import { defaultProfileId } from '@/lib/zernio/profile'

/** Saves the weekly queue times. A Server Action is a public POST endpoint: it checks who is asking and every value. */

const input = z.object({
  timezone: z.string().min(1).max(64),
  slots: z.array(z.object({ dayOfWeek: z.number().int().min(0).max(6), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) })).max(42),
})

export async function saveQueue(value: z.input<typeof input>): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await getSession()
    if (!session) return { ok: false, error: 'Sign in again to continue.' }
    const parsed = input.safeParse(value)
    if (!parsed.success) return { ok: false, error: 'Those times aren’t valid.' }
    try {
      new Intl.DateTimeFormat('en', { timeZone: parsed.data.timezone })
    } catch {
      return { ok: false, error: 'That timezone isn’t valid.' }
    }
    // the same time on the same day twice means nothing
    const unique = [...new Map(parsed.data.slots.map((s) => [`${s.dayOfWeek}-${s.time}`, s])).values()]
    await withZernio(
      session.email,
      'posts',
      async (zernio) => {
        const profileId = await defaultProfileId(zernio)
        await zernio.queue.updateQueueSlot({ body: { profileId, timezone: parsed.data.timezone, slots: unique, active: true, setAsDefault: true, reshuffleExisting: false } })
      },
      true,
    )
    return { ok: true }
  } catch (error) {
    return { ok: false, error: failureMessage(error) }
  }
}
