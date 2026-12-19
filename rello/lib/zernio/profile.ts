import 'server-only'
import type { Zernio } from '@/lib/zernio/api'

/**
 * Zernio groups connected accounts into "profiles" (think brands). Connecting an account needs one, and posts and
 * queues belong to one. Rello keeps it simple: the person uses their first profile, and if they have none (a new
 * Zernio workspace) Rello creates one called "Rello" the first time it is needed.
 */

type RawProfiles = { profiles?: { _id?: string; name?: string }[] }
type RawCreated = { profile?: { _id?: string } }

export async function defaultProfileId(zernio: Zernio): Promise<string> {
  const listed = (await zernio.profiles.listProfiles()).data as RawProfiles | undefined
  const first = listed?.profiles?.find((p) => p._id)
  if (first?._id) return first._id
  const created = (await zernio.profiles.createProfile({ body: { name: 'Rello' } })).data as RawCreated | undefined
  const id = created?.profile?._id
  if (!id) throw new Error('Zernio did not return the new profile')
  return id
}
