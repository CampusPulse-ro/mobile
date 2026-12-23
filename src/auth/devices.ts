/**
 * The student's other devices: signing them all out, and this phone's own push registration after
 * it. Changing the account's email signs them out too (the API does it by itself).
 */
import { api, problemType, unwrap } from '@/api/client'
import { registerForPush } from '@/push'

import { accessTokenAfterUnauthorized, getAccessToken } from './session'

/**
 * Registers this phone for notifications again: one registered before the API tied phones to
 * sessions is dropped with the others. Never throws.
 */
export const keepPush = () => registerForPush({ ask: false }).catch(() => undefined)

/** Signs out every device but this one; how many there were. */
export async function signOutOthers(): Promise<number> {
  const ask = async () => unwrap(await api.POST('/me/sessions/sign-out-others'))
  try {
    return (await ask()).signedOut
  } catch (error) {
    if (problemType(error) !== 'session-unknown') throw error
    // A token from before the API wrote the session into it: a new one has it.
    const token = await getAccessToken()
    if (token) await accessTokenAfterUnauthorized(token)
    return (await ask()).signedOut
  } finally {
    void keepPush()
  }
}
