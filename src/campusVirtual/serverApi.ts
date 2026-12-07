/**
 * The phone's Campus Virtual token and CampusPulse's server (api #86): `server.ts`'s decisions,
 * wired to the API and the phone's storage. The server keeps the token encrypted and calls Campus
 * Virtual for the web app and every other device; this app keeps using its own copy for its own
 * screens until they move to the API too.
 *
 * Kept apart from `index.ts`: the session imports that file, and the API client imports the
 * session, so the API calls live here.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'

import { api, ApiError, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import { meKey, type Me } from '@/auth/account'

import { disconnect, storedToken } from './index'
import {
  outcomeOfRefusal,
  syncStoredToken,
  type ServerConnection,
  type ServerOutcome,
  type SyncMark,
} from './server'

export type { ServerOutcome } from './server'

/** The last decision for this phone's token (`server.ts` `SyncMark`). Not secret. */
const MARK_KEY = 'campusVirtual.serverSync'

async function readMark(): Promise<SyncMark | null> {
  try {
    const raw = await AsyncStorage.getItem(MARK_KEY)
    if (raw === null) return null
    const value = JSON.parse(raw) as Partial<SyncMark>
    return typeof value.userId === 'string' && typeof value.outcome === 'string'
      ? { userId: value.userId, storedAt: value.storedAt ?? null, outcome: value.outcome }
      : null
  } catch {
    return null
  }
}

async function writeMark(mark: SyncMark): Promise<void> {
  await AsyncStorage.setItem(MARK_KEY, JSON.stringify(mark)).catch(() => undefined)
}

async function readServer(): Promise<ServerConnection> {
  return unwrap(await api.GET('/me/campus-virtual'))
}

/** `PUT /me/campus-virtual` with the token, and how it ended (`ServerOutcome`). Never throws. */
async function send(token: string): Promise<ServerOutcome> {
  try {
    unwrap(await api.PUT('/me/campus-virtual', { body: { token } }))
    return 'saved'
  } catch (error) {
    // No answer at all (offline, its 45 s timeout: `timeoutFor`) is `later`, as any refusal not listed.
    return outcomeOfRefusal(error instanceof ApiError ? error.type : null)
  }
}

/**
 * Right after a connect: hands the freshly stored token to the server and remembers the outcome
 * for the signed-in account, so the one-time hand-over (`syncWithServer`) doesn't send it again.
 */
export async function sendStoredToken(): Promise<ServerOutcome> {
  const stored = await storedToken()
  if (!stored) return 'later'
  const outcome = await send(stored.token)
  const me = queryClient.getQueryData<Me>(meKey)
  if (me && outcome !== 'later' && outcome !== 'needsUpt') {
    await writeMark({ userId: me.id, storedAt: stored.storedAt, outcome })
  }
  return outcome
}

let syncing: Promise<ServerOutcome | 'notNeeded'> | null = null

/**
 * The one-time hand-over for a token that was already on the phone (`server.ts`
 * `syncStoredToken`): run when the app opens signed in, and again when UPT gets linked. Never
 * throws; one at a time.
 */
export function syncWithServer(userId: string, uptLinked: boolean) {
  syncing ??= (async () => {
    try {
      const stored = await storedToken()
      const result = await syncStoredToken({
        userId,
        uptLinked,
        token: stored?.token ?? null,
        storedAt: stored?.storedAt ?? null,
        mark: await readMark(),
        readServer,
        send,
      })
      if (result.mark) await writeMark(result.mark)
      return result.outcome
    } catch {
      return 'later' as const
    } finally {
      syncing = null
    }
  })()
  return syncing
}

/**
 * What the server answered for the token now on the phone, when it refused it for good
 * (`wrongAccount`, `invalid`): the Campus Virtual card says so. Null otherwise.
 */
export async function serverRefusal(userId: string): Promise<'wrongAccount' | 'invalid' | null> {
  const [mark, stored] = await Promise.all([readMark(), storedToken()])
  if (!mark || !stored || mark.userId !== userId || mark.storedAt !== stored.storedAt) return null
  return mark.outcome === 'wrongAccount' || mark.outcome === 'invalid' ? mark.outcome : null
}

/**
 * The student's own Disconnect: the server forgets its copy first (`DELETE /me/campus-virtual`),
 * then the phone forgets its own. Throws (and keeps the phone's) when the server can't be reached,
 * so a disconnect never leaves the web app connected without saying so.
 */
export async function disconnectEverywhere(): Promise<void> {
  unwrap(await api.DELETE('/me/campus-virtual'))
  await disconnect()
  await AsyncStorage.removeItem(MARK_KEY).catch(() => undefined)
}
