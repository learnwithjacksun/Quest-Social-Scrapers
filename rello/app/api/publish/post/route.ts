import { composeInput, composePost } from '@/lib/publish/compose'
import { fail, failure, guard, ok, readJson } from '@/lib/publish/route'

/**
 * POST /api/publish/post: Compose's "send": create a post (now, later, as a draft or in the queue), or change a draft or
 * scheduled one. Might first move a downloaded file into Zernio, so a big video can take a while.
 */
export async function POST(request: Request) {
  const who = await guard(request)
  if (who instanceof Response) return who
  const parsed = composeInput.safeParse(await readJson(request, 200_000))
  if (!parsed.success) return fail('Something in that post isn’t valid.', 400)

  try {
    return ok({ ...(await composePost(who.email, parsed.data)) })
  } catch (error) {
    return failure(error, 'compose post')
  }
}
