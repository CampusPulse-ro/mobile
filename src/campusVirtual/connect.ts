/**
 * Connecting Campus Virtual from the phone: Campus Virtual's launch page in a Custom Tab (UPT's
 * Microsoft sign-in, or the lab's own login in a local build), Moodle's answer back on
 * `campuspulse://token=…`, checked against this attempt's passport, and the token straight to the
 * API. It is never written anywhere on the phone.
 */
import * as WebBrowser from 'expo-web-browser'

import { connectWithToken, type CampusVirtualStatus } from './api'
import { connectProblem, type ConnectProblem } from './problems'
import { checkRedirect, launchUrl, newPassport, REDIRECT_PREFIX, SITE_URL } from './redirect'

export type ConnectResult =
  | { kind: 'connected'; status: CampusVirtualStatus }
  | { kind: 'cancelled' }
  | { kind: 'problem'; problem: ConnectProblem }

export async function connectCampusVirtual(): Promise<ConnectResult> {
  const passport = newPassport()
  const result = await WebBrowser.openAuthSessionAsync(launchUrl(passport), REDIRECT_PREFIX)
  if (result.type !== 'success' || !('url' in result)) return { kind: 'cancelled' }
  const check = checkRedirect(result.url, passport)
  if (!check.ok) {
    return {
      kind: 'problem',
      problem: check.reason === 'site-mismatch' ? 'site-mismatch' : 'malformed',
    }
  }
  try {
    return { kind: 'connected', status: await connectWithToken(check.token) }
  } catch (error) {
    return { kind: 'problem', problem: connectProblem(error) }
  }
}

/**
 * Campus Virtual's sign-out page (it asks to confirm), for a Custom Tab signed in as another
 * account than the linked UPT one.
 */
export function signOutOfCampusVirtual(): Promise<unknown> {
  return WebBrowser.openBrowserAsync(`${SITE_URL}/login/logout.php`)
}
