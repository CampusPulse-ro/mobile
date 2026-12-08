/**
 * The two ways to sign in (the API's README, "Sign-in"): an email and a one-time code, or UPT's
 * Microsoft account. Both end with our own tokens, handed to the session. Signing in creates the
 * account when there is none: the app never calls `POST /me`.
 *
 * A UPT account the student unlinked from their CampusPulse account doesn't sign in to it again on
 * its own (api #69): "Continue with UPT" then answers `upt-previously-linked`, and the student
 * chooses to reconnect it to that account (a code to its email) or to make a new account.
 */
import { plainApi, problemType, unwrap } from '@/api/http'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { connectAfterUpt } from '@/campusVirtual/afterUpt'
import { currentLanguage, type Language } from '@/i18n'

import { meKey } from './account'
import { microsoftAccessToken } from './microsoft'
import { offerPersonalEmail } from './personalEmail'
import { previousAccountHint } from './refusals'
import { beginSession } from './session'
import type { TokenResponse } from './tokens'

export type EmailCodeSent = components['schemas']['EmailStartResponse']

/**
 * Asks the API to email a 6-digit code (`language` is the email's). The API answers the same
 * whether or not an account has that address.
 */
export async function sendEmailCode(email: string, language: Language): Promise<EmailCodeSent> {
  return unwrap(await plainApi.POST('/auth/email/start', { body: { email, language } }))
}

/** Signs in with the code from the email. */
export async function signInWithEmailCode(email: string, code: string): Promise<void> {
  await start(unwrap(await plainApi.POST('/auth/email/verify', { body: { email, code } })))
}

/** How "Continue with UPT" ended. `previouslyLinked` keeps the Entra token for the next step. */
export type UptSignIn =
  | { kind: 'signedIn' }
  | { kind: 'cancelled' }
  | { kind: 'previouslyLinked'; accessToken: string; emailHint: string }

/** "Continue with UPT": Microsoft's page, then its access token goes to the API. */
export async function signInWithUpt(): Promise<UptSignIn> {
  const accessToken = await microsoftAccessToken()
  if (!accessToken) return { kind: 'cancelled' }
  return signInWithUptToken(accessToken)
}

async function signInWithUptToken(accessToken: string): Promise<UptSignIn> {
  try {
    await start(
      unwrap(await plainApi.POST('/auth/microsoft', { body: { accessToken, createNew: false } })),
      { upt: true },
    )
    return { kind: 'signedIn' }
  } catch (error) {
    if (problemType(error) !== 'upt-previously-linked') throw error
    return { kind: 'previouslyLinked', accessToken, emailHint: previousAccountHint(error) }
  }
}

/** "Make a new account": a new CampusPulse account for this UPT account. */
export async function signInAsNewAccount(accessToken: string): Promise<void> {
  await start(
    unwrap(await plainApi.POST('/auth/microsoft', { body: { accessToken, createNew: true } })),
    { upt: true },
  )
}

export type ReconnectCodeSent = components['schemas']['MicrosoftReconnectStartResponse']

/**
 * "Reconnect it": a code to the old account's address. When there's nothing to reconnect any more
 * (the UPT account was linked again meanwhile), it just signs in instead: `null`.
 */
export async function startReconnect(accessToken: string): Promise<ReconnectCodeSent | null> {
  try {
    return unwrap(
      await plainApi.POST('/auth/microsoft/reconnect/start', {
        body: { accessToken, language: currentLanguage() },
      }),
    )
  } catch (error) {
    if (problemType(error) !== 'nothing-to-reconnect') throw error
    await signInNow(accessToken)
    return null
  }
}

/** Signs in with the reconnect code: the UPT account is linked to its old account again. */
export async function finishReconnect(accessToken: string, code: string): Promise<void> {
  try {
    await start(
      unwrap(
        await plainApi.POST('/auth/microsoft/reconnect/verify', { body: { accessToken, code } }),
      ),
      { upt: true },
    )
  } catch (error) {
    if (problemType(error) !== 'nothing-to-reconnect') throw error
    await signInNow(accessToken)
  }
}

/** Nothing to reconnect after all: a plain sign-in, which must not ask again. */
async function signInNow(accessToken: string) {
  const outcome = await signInWithUptToken(accessToken)
  if (outcome.kind !== 'signedIn') throw new Error('UPT sign-in asked to reconnect again')
}

async function start(tokens: TokenResponse, { upt = false }: { upt?: boolean } = {}) {
  // A new account made by "Continue with UPT" with its UPT address: the setup offers a personal one
  // for codes. Not one made by an email code to a UPT address (no UPT linked: its change would need
  // a second code, to that same Junk-prone mailbox).
  offerPersonalEmail(tokens.isNew && tokens.user.emailIsUpt && tokens.user.uptLinked)
  await beginSession(tokens)
  // The sign-in already says who this is: Profile and the UPT banner need no request for it.
  queryClient.setQueryData(meKey, tokens.user)
  // Signed in with UPT: Campus Virtual connects in the same go when it isn't already.
  if (upt) void connectAfterUpt()
}
