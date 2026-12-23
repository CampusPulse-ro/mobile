/**
 * Whose unsent work is on this phone: message drafts, files and text waiting to be handed in,
 * messages that didn't go. Signing out clears it with everything else. A session that ends by
 * itself (it expired, or was ended from another device) keeps it: the same student finds it after
 * signing in again, someone else signing in removes it, and after a month nobody has it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'

import { readStoredUnder } from '@/api/cacheStore'

const KEY = 'auth.workOwner'
const KEPT_FOR_MS = 30 * 24 * 60 * 60_000

type Owner = {
  id: string
  /** When the session ended by itself; null while there is one. */ endedAt: number | null
}

/** The last one written, so a refresh every 15 minutes doesn't write it again. */
let written: string | null = null

async function write(owner: Owner | null): Promise<void> {
  const next = owner && JSON.stringify(owner)
  if (next === written && next !== null) return
  written = next
  if (next) await AsyncStorage.setItem(KEY, next)
  else await AsyncStorage.removeItem(KEY)
}

/** The student whose work it is, or null: nobody's, or too old. */
export async function workOwner(): Promise<string | null> {
  try {
    const text = await AsyncStorage.getItem(KEY)
    const owner = text === null ? null : (JSON.parse(text) as Owner)
    if (!owner) return null
    return owner.endedAt !== null && Date.now() - owner.endedAt > KEPT_FOR_MS ? null : owner.id
  } catch {
    return null
  }
}

/** The session is this student's. */
export const ownWork = (id: string) => write({ id, endedAt: null }).catch(() => undefined)

/** Whose data the phone has: for a session from an app before this, which ended at its first refresh. */
async function lastAccount(): Promise<string | null> {
  const [profile] = await readStoredUnder(['me', 'profile']).catch(() => [])
  return (profile?.data as { id?: string } | undefined)?.id ?? null
}

/** The session ended by itself: what they hadn't sent stays, as theirs. */
export async function keepWork(): Promise<void> {
  const id = (await workOwner()) ?? (await lastAccount())
  if (id !== null) await write({ id, endedAt: Date.now() }).catch(() => undefined)
}

/** Signed out: nothing on this phone is anyone's. */
export const disownWork = () => write(null).catch(() => undefined)
