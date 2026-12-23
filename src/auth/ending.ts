/**
 * Sessions the student has left on this phone and that our server doesn't know about yet: signing
 * out works at once, also with no connection, and the server is told when there is one. It then
 * ends the session, and this phone gets no more notifications for it.
 */
import * as SecureStore from 'expo-secure-store'

import { plainApi } from '@/api/http'

const KEY = 'auth.ending'
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
}

async function waiting(): Promise<string[]> {
  try {
    return JSON.parse((await SecureStore.getItemAsync(KEY, OPTIONS)) ?? '[]') as string[]
  } catch {
    return []
  }
}

async function write(tokens: string[]): Promise<void> {
  if (tokens.length === 0) await SecureStore.deleteItemAsync(KEY, OPTIONS)
  else await SecureStore.setItemAsync(KEY, JSON.stringify(tokens), OPTIONS)
}

/** One at a time, in order: what one adds, another doesn't overwrite. */
let turn: Promise<void> = Promise.resolve()
const inTurn = (work: () => Promise<void>) => (turn = turn.then(work).catch(() => undefined))

/** Tells the server about every session left; those it didn't hear of stay for the next time. */
export const endLeftSessions = () =>
  inTurn(async () => {
    const left: string[] = []
    const tokens = await waiting()
    for (const refreshToken of tokens) {
      const status = await plainApi
        .POST('/auth/sign-out', { body: { refreshToken } })
        .then((answer) => answer.response.status)
        .catch(() => 0)
      if (status === 0 || status === 429 || status >= 500) left.push(refreshToken)
    }
    if (left.length < tokens.length) await write(left)
  })

/** A session the student left: kept until the server has heard of it. */
export function endSession(refreshToken: string): Promise<void> {
  void inTurn(async () => write([...(await waiting()), refreshToken].slice(-5)))
  return endLeftSessions()
}
