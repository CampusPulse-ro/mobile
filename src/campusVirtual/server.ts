/**
 * Handing the phone's Campus Virtual token to CampusPulse's server (CampusPulse-ro/api#86), which
 * keeps it encrypted so the web app and every other device can use the same connection. The phone
 * keeps its own token for its own Campus Virtual screens; the server checks the token with Campus
 * Virtual and keeps it only when that Moodle account is the account's linked UPT account.
 *
 * This file is the decision logic only: the API calls and the stored values are passed in, so it
 * runs (and is checked against an API) outside the app. `index.ts` wires it to the real ones.
 */
import type { components } from '@/api/schema'

/** What `GET /me/campus-virtual` says (never the token). */
export type ServerConnection = components['schemas']['CampusVirtualStatus']

/**
 * How handing the token over ended:
 * - `saved`: the server keeps it now;
 * - `needsUpt`: this CampusPulse account has no UPT account linked (link it, then it's sent again);
 * - `wrongAccount`: the token is another Campus Virtual account than the linked UPT one;
 * - `invalid`: Campus Virtual told the server it doesn't accept the token;
 * - `later`: no answer (offline, the server or Campus Virtual down, too many requests): try again.
 */
export type ServerOutcome = 'saved' | 'needsUpt' | 'wrongAccount' | 'invalid' | 'later'

/** The outcome of a refused `PUT /me/campus-virtual`, from the problem `type` it answered with
 * (null: no answer at all). Anything else is worth trying again later. */
export function outcomeOfRefusal(type: string | null): ServerOutcome {
  switch (type) {
    case 'campus-virtual-needs-upt':
      return 'needsUpt'
    case 'campus-virtual-wrong-account':
      return 'wrongAccount'
    case 'campus-virtual-token-invalid':
      return 'invalid'
    default:
      return 'later'
  }
}

/** Outcomes that asking again with the same token wouldn't change, so they are remembered. */
export function isFinal(outcome: ServerOutcome | 'notNeeded'): boolean {
  return outcome !== 'later' && outcome !== 'needsUpt'
}

/**
 * Whether the phone's stored token should go to the server: when the server has none
 * (`notConnected`), or when Campus Virtual refused the server's (`reconnect`) and the phone's is
 * newer than that refusal. A token stored by an app version that didn't note when (`storedAt`
 * null) counts as newer: sending it costs one request, and an expired one is refused (`invalid`).
 * A working server connection (`connected`) is left alone.
 */
export function shouldSend(
  server: Pick<ServerConnection, 'status' | 'refusedAt'>,
  storedAt: number | null,
): boolean {
  if (server.status === 'notConnected') return true
  if (server.status !== 'reconnect') return false
  if (storedAt === null) return true
  const refusedAt = server.refusedAt ? Date.parse(server.refusedAt) : NaN
  return Number.isNaN(refusedAt) || storedAt > refusedAt
}

/** What was decided for one account and one stored token, so it isn't decided again. */
export interface SyncMark {
  userId: string
  storedAt: number | null
  outcome: ServerOutcome | 'notNeeded'
}

export interface SyncInput {
  /** The signed-in CampusPulse account. */
  userId: string
  uptLinked: boolean
  /** The phone's stored token, and when it was stored (null: before this was noted). */
  token: string | null
  storedAt: number | null
  /** The last decision remembered on this phone. */
  mark: SyncMark | null
  readServer: () => Promise<ServerConnection>
  send: (token: string) => Promise<ServerOutcome>
}

export interface SyncResult {
  outcome: ServerOutcome | 'notNeeded'
  /** The decision to remember, or null to decide again next time. */
  mark: SyncMark | null
}

/**
 * The one-time hand-over of a token that was already on the phone. Nothing without a token or
 * without UPT linked (the server would refuse it; once UPT is linked it runs again), nor when this
 * account and token were decided before. Otherwise it asks the server, sends the token when
 * `shouldSend` says so, and returns the decision to remember: final outcomes are, `later` and
 * `needsUpt` (UPT unlinked meanwhile) are not.
 */
export async function syncStoredToken(input: SyncInput): Promise<SyncResult> {
  const { userId, token, storedAt, mark } = input
  if (token === null || !input.uptLinked) return { outcome: 'notNeeded', mark: null }
  if (mark && mark.userId === userId && mark.storedAt === storedAt) {
    return { outcome: 'notNeeded', mark: null }
  }
  let server: ServerConnection
  try {
    server = await input.readServer()
  } catch {
    return { outcome: 'later', mark: null }
  }
  if (!shouldSend(server, storedAt)) {
    return { outcome: 'notNeeded', mark: { userId, storedAt, outcome: 'notNeeded' } }
  }
  const outcome = await input.send(token)
  return { outcome, mark: isFinal(outcome) ? { userId, storedAt, outcome } : null }
}
