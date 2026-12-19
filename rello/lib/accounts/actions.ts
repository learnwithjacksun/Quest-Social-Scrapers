'use server'

import { updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { getSession } from '@/lib/auth/session'
import { appUrl } from '@/lib/env'
import { targetsTag } from '@/lib/publish/targets'
import { safeHref } from '@/lib/safe'
import { describeZernioError, withZernio, type ProblemKind } from '@/lib/zernio/api'
import { connectableIds } from '@/lib/zernio/platforms'
import { defaultProfileId } from '@/lib/zernio/profile'

/**
 * Connect and disconnect social accounts. Both are forms (they work without JavaScript) that end in a redirect:
 * the page they return to says what happened, through a short code in the address, never free text.
 */

const accountId = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/)

const back = (problem: string) => `/dashboard/accounts?problem=${problem}`

async function who(): Promise<string> {
  const session = await getSession()
  if (!session) redirect('/signup')
  return session.email
}

/** Where Zernio sends the person after connecting: our own small route, which forgets the cached "can post" answer first. */
function returnUrl(platform: string): string | undefined {
  try {
    const base = appUrl()
    return base ? `${base}/api/accounts/connected?platform=${encodeURIComponent(platform)}` : undefined
  } catch {
    return undefined
  }
}

async function authUrlFor(email: string, platform: string, reconnect?: string): Promise<string> {
  return withZernio(
    email,
    'accounts',
    async (zernio) => {
      const profileId = await defaultProfileId(zernio)
      const ask = async (redirect_url?: string) => {
        const res = await zernio.connect.getConnectUrl({
          path: { platform: platform as 'instagram' },
          query: { profileId, ...(redirect_url ? { redirect_url } : {}), ...(reconnect ? { reconnectAccountId: reconnect } : {}) },
        })
        const link = safeHref((res.data as { authUrl?: string } | undefined)?.authUrl)
        // Zernio's own page (or the platform's) is where the person signs in: https only
        if (!link || !link.startsWith('https://')) throw new Error('Zernio did not return a sign-in link')
        return link
      }
      const to = returnUrl(platform)
      try {
        return await ask(to)
      } catch (error) {
        // a return address Zernio won't take (say http://localhost): connect anyway, Zernio shows its own "done" page
        if (to && describeZernioError(error).kind === 'invalid') return ask()
        throw error
      }
    },
    true,
  )
}

async function startConnect(platformValue: unknown, reconnectValue?: unknown): Promise<never> {
  const email = await who()
  const platform = typeof platformValue === 'string' && connectableIds.includes(platformValue) ? platformValue : null
  const reconnect = reconnectValue === undefined || reconnectValue === '' ? undefined : accountId.safeParse(reconnectValue).data
  if (!platform || (reconnectValue !== undefined && reconnectValue !== '' && !reconnect)) redirect(back('failed'))

  let url: string | undefined
  let problem: ProblemKind = 'failed'
  try {
    url = await authUrlFor(email, platform, reconnect)
  } catch (error) {
    problem = describeZernioError(error).kind
  }
  // redirect() works by throwing, so it stays outside the try
  redirect(url ?? back(problem))
}

/** <form action={connectAccount}> with a hidden "platform". */
export async function connectAccount(formData: FormData): Promise<void> {
  await startConnect(formData.get('platform'))
}

/** <form action={reconnectAccount}> with hidden "platform" and "account". */
export async function reconnectAccount(formData: FormData): Promise<void> {
  await startConnect(formData.get('platform'), formData.get('account') ?? '')
}

/** <form action={disconnectAccount}> with a hidden "account". Removes it from Zernio; its posts stay in Zernio's history. */
export async function disconnectAccount(formData: FormData): Promise<void> {
  const email = await who()
  const id = accountId.safeParse(formData.get('account'))
  if (!id.success) redirect(back('failed'))

  let problem: ProblemKind | undefined
  try {
    await withZernio(email, 'accounts', (zernio) => zernio.accounts.deleteAccount({ path: { accountId: id.data } }), true)
  } catch (error) {
    problem = describeZernioError(error).kind
  }
  updateTag(targetsTag(email))
  redirect(problem ? back(problem) : '/dashboard/accounts?removed=1')
}
