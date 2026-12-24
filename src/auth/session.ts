/**
 * The signed-in student: our session tokens (`tokens.ts`) wired to the phone, and the state screens
 * read.
 *
 * - Our refresh token is in SecureStore (this device only, never in a backup); the access token in
 *   memory. `getAccessToken()` refreshes it when needed; a refresh the API refuses signs out.
 * - **Phones signed in by app 0.1.3** hold a Microsoft refresh token instead (`legacy.ts`). The
 *   first time a token is needed, it is exchanged once: Microsoft gives a fresh Entra access token,
 *   `POST /auth/microsoft` gives our tokens, and the Microsoft one is deleted. That call never
 *   brings back an account the student deleted elsewhere: when it answers `isNew`, the account it
 *   just made is deleted again and the student is signed out.
 * - Signing in happens in `signIn.ts`, which hands the tokens to `beginSession`.
 */
import { onlineManager } from '@tanstack/react-query'
import * as SecureStore from 'expo-secure-store'
import { useSyncExternalStore } from 'react'

import { ApiError, plainApi, unwrap } from '@/api/http'
import { forgetLegacyToken } from '@/campusVirtual/legacyToken'

import { endLeftSessions, endSession } from './ending'
import {
  clearMicrosoftRefreshToken,
  readMicrosoftRefreshToken,
  saveMicrosoftRefreshToken,
} from './legacy'
import { isRefusedByMicrosoft, refreshMicrosoft } from './microsoft'
import { offerPersonalEmail } from './personalEmail'
import { createTokenKeeper, subjectOf, type Recovered, type TokenResponse } from './tokens'
import { disownWork, keepWork, ownWork, workOwner } from './workOwner'

export type SessionStatus = 'loading' | 'signedOut' | 'signedIn'
export type SignOutNotice = 'accountGone' | 'expired' | 'uptUnlinked' | null

type State = {
  status: SessionStatus
  notice: SignOutNotice
  /** Signed out only because the phone couldn't read whether there is a session: nothing is forgotten. */
  unread?: boolean
}

let state: State = { status: 'loading', notice: null }
const listeners = new Set<() => void>()

function setState(next: State) {
  state = next
  listeners.forEach((listener) => listener())
}

/** The session state for screens: re-renders when it changes. */
export function useSession(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}

// --- what goes with a session ---

/** Clears everything of the student on this phone, unsent work too (the root layout knows it all). */
let forgetStudent: () => Promise<void> = async () => undefined
export const forgetStudentWith = (forget: () => Promise<void>) => {
  forgetStudent = forget
}

const leaving = new Set<() => void>()
/** Runs whenever a session ends, however it does. */
export const onSessionEnd = (listener: () => void) => {
  leaving.add(listener)
}

// --- storage ---

const KEY = 'auth.session.refreshToken'
const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
}

const store = {
  read: () => SecureStore.getItemAsync(KEY, STORE_OPTIONS),
  write: (refreshToken: string) => SecureStore.setItemAsync(KEY, refreshToken, STORE_OPTIONS),
  clear: () => SecureStore.deleteItemAsync(KEY, STORE_OPTIONS),
}

// --- the API calls the session makes itself ---

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * `POST /auth/refresh`. The API rotates the token as it answers; when that answer is lost (a
 * timeout, a dropped connection), the old token still works for a minute while the new one is
 * unused, and after that it counts as stolen and ends the session. So a refresh that never got an
 * answer is tried again within that minute (three tries take at most ~52 s).
 */
async function refreshSession(refreshToken: string): Promise<TokenResponse | 'left' | 'ended'> {
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await plainApi.POST('/auth/refresh', { body: { refreshToken } })
      if (result.response.status === 401)
        return result.error?.type === 'session-ended' ? 'left' : 'ended'
      const tokens = unwrap(result)
      // A phone that signed in with an app before `workOwner` learns it here.
      const student = subjectOf(tokens.accessToken)
      if (student) void ownWork(student)
      return tokens
    } catch (error) {
      if (error instanceof ApiError || attempt === 3) throw error
      await wait(attempt === 1 ? 2000 : 5000)
    }
  }
}

/**
 * Deletes the account a token belongs to, retried a few times: it runs right after a call on the
 * same network worked, so a failure is most likely a moment's dropout. Resolves whether it worked.
 */
async function deleteAccount(accessToken: string): Promise<boolean> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await plainApi.DELETE('/me', {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (result.response.ok || result.response.status === 404) return true
    } catch {
      // Tried again below.
    }
    if (attempt < 3) await wait(attempt * 2000)
  }
  return false
}

/** The one-time exchange of an app 0.1.3 Microsoft session (see the top of this file). */
async function exchangeMicrosoftSession(): Promise<Recovered | 'ended' | null> {
  const stored = await readMicrosoftRefreshToken()
  if (!stored) return null
  let microsoft: Awaited<ReturnType<typeof refreshMicrosoft>>
  try {
    microsoft = await refreshMicrosoft(stored)
  } catch (error) {
    if (!isRefusedByMicrosoft(error)) throw error
    await clearMicrosoftRefreshToken().catch(() => undefined)
    return 'ended'
  }
  // Microsoft rotates its refresh tokens: keep the new one until the exchange has worked.
  if (microsoft.refreshToken !== stored) {
    await saveMicrosoftRefreshToken(microsoft.refreshToken).catch(() => undefined)
  }

  const result = await plainApi.POST('/auth/microsoft', {
    body: { accessToken: microsoft.accessToken, createNew: false },
  })
  // Microsoft's token refused (422 since api #69, 401 before): the session is over.
  if (result.response.status === 401 || result.response.status === 422) {
    await clearMicrosoftRefreshToken().catch(() => undefined)
    return 'ended'
  }
  // A UPT account the student unlinked (409 `upt-previously-linked`, api #69): only "Continue with
  // UPT" can go on, where the student chooses to reconnect it or make a new account. Signed out
  // with that reason, not "expired".
  if (result.response.status === 409) {
    await clearMicrosoftRefreshToken().catch(() => undefined)
    await signOut('uptUnlinked')
    return null
  }
  const tokens = unwrap(result)
  if (tokens.isNew) {
    // There was no account any more: the student deleted it (maybe on another device). Undo the
    // one this call just made, so a phone that still held tokens can't bring it back. If even the
    // retries fail, its session is ended at least, and the empty account stays.
    if (!(await deleteAccount(tokens.accessToken))) {
      console.warn('[auth] the re-created account could not be deleted')
      await plainApi
        .POST('/auth/sign-out', { body: { refreshToken: tokens.refreshToken } })
        .catch(() => undefined)
    }
    await signOut('accountGone')
    return null
  }
  console.warn('[auth] the Microsoft session was exchanged for a CampusPulse one')
  return { tokens, onStored: () => clearMicrosoftRefreshToken().catch(() => undefined) }
}

const keeper = createTokenKeeper({
  store,
  refresh: refreshSession,
  recover: exchangeMicrosoftSession,
  onEnded: (reason) => signOut(reason === 'expired' ? 'expired' : null, reason === 'left'),
})

// --- what the rest of the app uses ---

/**
 * The stored session, or `unread`: a Keystore read that failed or never answers (seen on some
 * Android devices) says nothing about whether there is one.
 */
const LOAD_TIMEOUT_MS = 4000
const readStored = (): Promise<string | null | 'unread'> =>
  Promise.race([
    (async () => (await store.read()) ?? (await readMicrosoftRefreshToken()))().catch(
      () => 'unread' as const,
    ),
    wait(LOAD_TIMEOUT_MS).then(() => 'unread' as const),
  ])

/** When to read again after that (ms, each after the read before it). */
const READ_AGAIN = [1000, 5000, 15_000, 60_000]

/** Reads the stored session once, at app start. Offline still counts as signed in. */
export async function loadSession(): Promise<void> {
  // What a sign-out with no connection left to do.
  void endLeftSessions()
  onlineManager.subscribe((online) => {
    if (online) void endLeftSessions()
  })
  let found = await readStored()
  for (const pause of READ_AGAIN) {
    if (found !== 'unread') break
    // The splash can't stay up for this: they can sign in, or it is found after all.
    if (state.status === 'loading') setState({ status: 'signedOut', notice: null, unread: true })
    await wait(pause)
    if (!state.unread) return
    found = await readStored()
    if (!state.unread) return
  }
  if (found === 'unread') return
  if (!found) {
    // Opened again after a session that ended by itself: what they hadn't sent is still here.
    const kept = (await workOwner()) !== null
    return setState({ status: 'signedOut', notice: kept ? 'expired' : null })
  }
  setState({ status: 'signedIn', notice: null })
  // Get an access token now, so the first screen's requests don't each wait for one.
  void getAccessToken().catch(() => undefined)
}

/** A valid access token for our API (refreshed when needed), or null when signed out. */
export async function getAccessToken(): Promise<string | null> {
  return state.status === 'signedIn' ? keeper.accessToken() : null
}

/** After our API answered 401 to a request sent with `sent`: the token to retry it with, once. */
export async function accessTokenAfterUnauthorized(sent: string): Promise<string | null> {
  return state.status === 'signedIn' ? keeper.afterUnauthorized(sent) : null
}

/** The API refused a token it was just given: this session doesn't work, sign out. */
export async function sessionRefused(token: string): Promise<void> {
  if (state.status === 'signedIn' && keeper.isCurrent(token)) await signOut('expired')
}

/** The API says the account of this token is gone (`404 account-gone`): deleted, maybe elsewhere. */
export async function sessionGone(token: string): Promise<void> {
  if (state.status === 'signedIn' && keeper.isCurrent(token)) await signOut('accountGone')
}

/** Starts the session a sign-in returned (`signIn.ts`). */
export async function beginSession(tokens: TokenResponse): Promise<void> {
  // What a session that ended by itself left here is only for the same student.
  const student = subjectOf(tokens.accessToken)
  if (student === null || student !== (await workOwner())) await forgetStudent()
  if (student) await ownWork(student)
  await keeper.begin(tokens)
  // A phone that signs in fresh has no use for an old Microsoft session any more.
  await clearMicrosoftRefreshToken().catch(() => undefined)
  setState({ status: 'signedIn', notice: null })
}

/**
 * Drops the tokens, and the Campus Virtual connection with them: its token is full access to the
 * student's Moodle account and must not stay for whoever signs in next. `notice` says why on the
 * sign-in screen (deleted elsewhere, expired); without one it's the student's own sign-out: it is
 * done on this phone at once, and the server hears of it when it can (`ending.ts`), unless it said so
 * itself (`isOver`: they signed out here from another device). A session that ended by itself keeps
 * what they hadn't sent (`workOwner.ts`).
 */
export async function signOut(notice: SignOutNotice = null, isOver = false): Promise<void> {
  offerPersonalEmail(false)
  try {
    const refreshToken = await keeper.forget()
    if (refreshToken && notice === null && !isOver) void endSession(refreshToken)
    await (notice === 'expired' || notice === 'uptUnlinked' ? keepWork() : disownWork())
    await Promise.allSettled([clearMicrosoftRefreshToken(), forgetLegacyToken()])
  } finally {
    leaving.forEach((listener) => listener())
    setState({ status: 'signedOut', notice })
  }
}
