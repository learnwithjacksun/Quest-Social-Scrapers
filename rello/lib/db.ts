import 'server-only'
import { type Collection, MongoClient } from 'mongodb'
import { mongoEnv } from '@/lib/env'

export type UserDoc = { email: string; created_at: Date; last_login_at: Date }

/** One emailed code. Stored hashed, and kept an hour after it is made (for the per-hour send limit). */
export type LoginCodeDoc = {
  email: string
  code_hash: string
  attempts: number
  used: boolean
  /** The minute this code was made in. Unique with `email`, so parallel requests can't each send a code. */
  slot: number
  created_at: Date
  expires_at: Date
  purge_at: Date
}

/** A signed-in browser. Only the hash of the cookie's token is stored. */
export type SessionDoc = { token_hash: string; email: string; created_at: Date; expires_at: Date }

/**
 * A person's linked Zernio account (OAuth). One per Rello user, keyed by their email.
 * The two tokens are sealed (lib/secret-box.ts); Zernio rotates the refresh token on every use.
 */
export type ZernioLinkDoc = {
  email: string
  /** Zernio's stable id for the person, and the workspace they picked when approving. */
  zernio_user_id: string
  workspace_id: string
  /** For display only: from Zernio's userinfo, which needs the `email` scope. */
  zernio_email?: string
  zernio_name?: string
  scope: string
  access_token: string
  access_expires_at: Date
  refresh_token: string
  linked_at: Date
  updated_at: Date
}

/** A link attempt in flight: the OAuth `state` (hashed) and PKCE verifier, tied to the signed-in person who started it. */
export type ZernioAuthDoc = {
  state_hash: string
  email: string
  code_verifier: string
  created_at: Date
  expires_at: Date
}

/** A post the person bookmarked from Search or Discover. A small snapshot, so the Saved list shows without asking the platform again. */
export type SavedItemDoc = {
  email: string
  url: string
  platform: string
  snapshot: {
    title: string | null
    text: string | null
    thumbnail: string | null
    author: string | null
    username: string | null
    avatar: string | null
    type: string
  }
  created_at: Date
}

/** A search the person ran (most recent 50 kept; each distinct search once, its time refreshed). Deleted after 90 days. */
export type SearchHistoryDoc = {
  email: string
  /** type + platforms + query: the same search twice is one row */
  key: string
  platforms: string[]
  type: string
  q: string
  at: Date
}

/** A link the person looked up on Downloads. Deleted after 90 days. */
export type DownloadHistoryDoc = {
  email: string
  url: string
  platform: string
  title: string | null
  thumbnail: string | null
  at: Date
}

const HISTORY_TTL_SECONDS = 90 * 24 * 3600

// kept on globalThis so dev hot reloads reuse one connection instead of opening a new one each time
const g = globalThis as typeof globalThis & {
  _relloMongo?: Promise<MongoClient>
  _relloIndexes?: Promise<void>
}

export type Collections = {
  users: Collection<UserDoc>
  codes: Collection<LoginCodeDoc>
  sessions: Collection<SessionDoc>
  zernioLinks: Collection<ZernioLinkDoc>
  zernioAuth: Collection<ZernioAuthDoc>
  savedItems: Collection<SavedItemDoc>
  searchHistory: Collection<SearchHistoryDoc>
  downloadHistory: Collection<DownloadHistoryDoc>
}

/** Connected collections, with their indexes in place. A failed attempt is retried on the next call. */
export async function collections(): Promise<Collections> {
  const { MONGODB_URI, MONGODB_DB } = mongoEnv()

  g._relloMongo ??= new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 8_000 }).connect().catch((error) => {
    g._relloMongo = undefined
    throw error
  })
  const db = (await g._relloMongo).db(MONGODB_DB)

  const cols: Collections = {
    users: db.collection<UserDoc>('users'),
    codes: db.collection<LoginCodeDoc>('login_codes'),
    sessions: db.collection<SessionDoc>('sessions'),
    zernioLinks: db.collection<ZernioLinkDoc>('zernio_links'),
    zernioAuth: db.collection<ZernioAuthDoc>('zernio_auth'),
    savedItems: db.collection<SavedItemDoc>('saved_items'),
    searchHistory: db.collection<SearchHistoryDoc>('search_history'),
    downloadHistory: db.collection<DownloadHistoryDoc>('download_history'),
  }

  g._relloIndexes ??= Promise.all([
    cols.users.createIndex({ email: 1 }, { unique: true }),
    cols.codes.createIndex({ email: 1, created_at: -1 }),
    cols.codes.createIndex({ email: 1, slot: 1 }, { unique: true }),
    cols.codes.createIndex({ purge_at: 1 }, { expireAfterSeconds: 0 }),
    cols.sessions.createIndex({ token_hash: 1 }, { unique: true }),
    cols.sessions.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),
    cols.zernioLinks.createIndex({ email: 1 }, { unique: true }),
    cols.zernioAuth.createIndex({ state_hash: 1 }, { unique: true }),
    cols.zernioAuth.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),
    cols.savedItems.createIndex({ email: 1, url: 1 }, { unique: true }),
    cols.savedItems.createIndex({ email: 1, created_at: -1 }),
    cols.searchHistory.createIndex({ email: 1, key: 1 }, { unique: true }),
    cols.searchHistory.createIndex({ email: 1, at: -1 }),
    cols.searchHistory.createIndex({ at: 1 }, { expireAfterSeconds: HISTORY_TTL_SECONDS }),
    cols.downloadHistory.createIndex({ email: 1, url: 1 }, { unique: true }),
    cols.downloadHistory.createIndex({ email: 1, at: -1 }),
    cols.downloadHistory.createIndex({ at: 1 }, { expireAfterSeconds: HISTORY_TTL_SECONDS }),
  ]).then(
    () => undefined,
    (error) => {
      g._relloIndexes = undefined
      throw error
    },
  )
  await g._relloIndexes

  return cols
}
