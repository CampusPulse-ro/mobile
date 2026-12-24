/**
 * Linking a UPT account (api #263): Microsoft's sign-in, then the API, which may first want a code
 * from the account's email, so that nobody links theirs in a session left open.
 */
import { api, problemType, unwrap } from '@/api/client'
import type { components } from '@/api/schema'
import { currentLanguage } from '@/i18n'

import { microsoftAccessToken } from './microsoft'
import { linkCodeHint } from './refusals'

type Me = components['schemas']['MeResponse']

/** Microsoft's answer while its link waits for the code: only in memory. */
let waiting: string | null = null

async function post(accessToken: string): Promise<Me> {
  const me = unwrap(await api.POST('/me/identities/upt-microsoft', { body: { accessToken } }))
  waiting = null
  return me
}

/** The account, with UPT linked; the masked address of the code it takes; null: page closed. */
export async function link(): Promise<Me | { codeTo: string } | null> {
  const accessToken = await microsoftAccessToken()
  if (!accessToken) return null
  try {
    return await post(accessToken)
  } catch (error) {
    if (problemType(error) !== 'link-code-required') throw error
    waiting = accessToken
    return { codeTo: linkCodeHint(error) }
  }
}

/** Sends the code. The account when none is needed any more: it is linked then. */
export async function sendLinkCode() {
  try {
    const body = { language: currentLanguage() }
    return unwrap(await api.POST('/me/identities/upt-microsoft/link/start', { body }))
  } catch (error) {
    if (problemType(error) !== 'link-code-not-needed') throw error
    const accessToken = waiting ?? (await microsoftAccessToken())
    if (!accessToken) throw error
    return post(accessToken)
  }
}

/**
 * Links with the code. Microsoft's answer from before works for about an hour; after that, or when
 * the app was closed meanwhile, its page opens once more, and the code stays good. Null when the
 * student closed that page.
 */
export async function linkWithCode(code: string): Promise<Me | null> {
  for (let again = false; ; again = true) {
    const accessToken = (waiting ??= await microsoftAccessToken())
    if (!accessToken) return null
    try {
      const body = { accessToken, code }
      const me = unwrap(await api.POST('/me/identities/upt-microsoft/link/verify', { body }))
      waiting = null
      return me
    } catch (error) {
      if (problemType(error) !== 'microsoft-token-invalid') throw error
      waiting = null
      if (again) throw error
    }
  }
}
