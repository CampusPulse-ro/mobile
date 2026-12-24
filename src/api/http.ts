/**
 * What every call to our API shares: the timeout, the retry after a refused token, `unwrap` and
 * `ApiError`. Separate from `client.ts` because the session (src/auth) calls the API too, for
 * `/auth/*`, and `client.ts` imports the session for its tokens. No React Native import, so the
 * token handling can also be run against the stage API outside the app.
 */
import createClient from 'openapi-fetch'

import { apiBase } from '@/config'

import type { components, paths } from './schema'
import { heardServerTime } from './serverTime'

/** Every problem `type` the API documents (its contract's `ProblemType`). */
export type ProblemType = components['schemas']['ProblemType']

/** Every error body (RFC 9457). The schemas with extension fields build on it: auth/refusals.ts. */
export type ProblemDetails = components['schemas']['ProblemDetails']

/** How long a request may take. React Native sets no timeout on Android (iOS: 60 s). */
const TIMEOUT_MS = 15_000

/**
 * Handing the Campus Virtual token to the API or removing it (`PUT`/`DELETE /me/campus-virtual`):
 * for a PUT the API first checks the token with Campus Virtual (two calls, each allowed 20 s), so
 * giving up after 15 s could say "couldn't reach" about a connection the server did keep.
 */
const CAMPUS_VIRTUAL_TIMEOUT_MS = 45_000

/**
 * Saving an assignment's submission or an essay's files in a quiz, or posting in a forum, streams
 * files through the API to Campus
 * Virtual: on a slow phone connection that takes minutes, not seconds.
 */
const SUBMISSION_TIMEOUT_MS = 5 * 60_000

/**
 * How long `request` may take: `SUBMISSION_TIMEOUT_MS` for a write that can have files, `CAMPUS_VIRTUAL_
 * TIMEOUT_MS` for a write that goes on to Campus Virtual (connecting, a completion, submitting),
 * else `TIMEOUT_MS`.
 */
export function timeoutFor(request: Pick<Request, 'method' | 'url'>): number {
  // No URL parsing: React Native's URL lacks parts of the standard.
  const path = request.url.split(/[?#]/)[0].replace(/\/+$/, '')
  const method = request.method.toUpperCase()
  if (method === 'GET') return TIMEOUT_MS
  if (/\/(submission|discussions|replies|attachments\/\d+)$/.test(path))
    return SUBMISSION_TIMEOUT_MS
  return path.includes('/me/campus-virtual') ? CAMPUS_VIRTUAL_TIMEOUT_MS : TIMEOUT_MS
}

/** A request that took longer than its timeout; shown like any other "can't reach" failure. */
export class TimeoutError extends Error {
  constructor(ms: number = TIMEOUT_MS) {
    super(`API request timed out after ${ms / 1000} s`)
    this.name = 'TimeoutError'
  }
}

/**
 * `fetch` with a timeout (`timeoutFor`) that also follows the caller's signal (TanStack Query
 * cancels requests it no longer needs). A plain AbortController + setTimeout, because React
 * Native's AbortSignal has no `timeout()` or `any()`.
 */
export function fetchWithTimeout(request: Request): Promise<Response> {
  const controller = new AbortController()
  const outer = request.signal
  const ms = timeoutFor(request)
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, ms)
  const followOuter = () => controller.abort()
  if (outer?.aborted) controller.abort()
  else outer?.addEventListener('abort', followOuter)

  return fetch(request, { signal: controller.signal })
    .then((response) => {
      heardServerTime(response.headers.get('Date'))
      return response
    })
    .catch((error: unknown) => {
      throw timedOut ? new TimeoutError(ms) : error
    })
    .finally(() => {
      clearTimeout(timer)
      outer?.removeEventListener('abort', followOuter)
    })
}

const BEARER = /^Bearer (.+)$/

/**
 * A 401 about the token the request carried: the API's bare challenge. Since api #69 every 401
 * means our token (a refused Microsoft token is a 422); a 401 with a problem body is still left
 * alone, as an endpoint's own answer.
 */
function tokenRefused(response: Response): boolean {
  return (
    response.status === 401 &&
    !(response.headers.get('Content-Type') ?? '').includes('application/problem+json')
  )
}

/**
 * The account behind the token doesn't exist (any more): `404 account-gone`, on every per-student
 * endpoint (api #69). Read from a copy, so the caller still gets the body.
 */
async function accountGone(response: Response): Promise<boolean> {
  if (response.status !== 404) return false
  if (!(response.headers.get('Content-Type') ?? '').includes('application/problem+json'))
    return false
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null)
  return (body as Partial<ProblemDetails> | null)?.type === 'account-gone'
}

/**
 * `fetchWithTimeout` for requests that carry the session's access token: when the API refuses the
 * token, it asks the session for a fresh one (one refresh) and retries the request once. The token
 * may have expired on the way, or the phone's clock is off. Refused again with a fresh token, the
 * session doesn't work: `refused` signs out. An `account-gone` answer (the account was deleted,
 * maybe on another device) signs out too, with that reason (`gone`).
 */
export function fetchWithSession(session: {
  afterUnauthorized: (sent: string) => Promise<string | null>
  refused: (token: string) => Promise<void>
  gone: (token: string) => Promise<void>
}) {
  const answered = async (response: Response, token: string) => {
    // Signing out can fail on the phone (storage): the caller still gets the API's answer.
    if (await accountGone(response)) await session.gone(token).catch(() => undefined)
    return response
  }
  return async (request: Request): Promise<Response> => {
    const sent = BEARER.exec(request.headers.get('Authorization') ?? '')?.[1]
    if (!sent) return fetchWithTimeout(request)
    // A request's body can be sent only once: keep a copy for the retry.
    const retry = request.clone()
    const response = await fetchWithTimeout(request)
    if (!tokenRefused(response)) return answered(response, sent)

    const fresh = await session.afterUnauthorized(sent)
    if (!fresh) return response
    retry.headers.set('Authorization', `Bearer ${fresh}`)
    const retried = await fetchWithTimeout(retry)
    if (tokenRefused(retried)) await session.refused(fresh)
    return answered(retried, fresh)
  }
}

/**
 * The API without the signed-in student's token: for `/auth/*` (signing in, refreshing, signing
 * out), which the session itself calls. Everything else goes through `api` in `client.ts`.
 */
export const plainApi = createClient<paths>({ baseUrl: apiBase, fetch: fetchWithTimeout })

/**
 * A response from our API that wasn't a success (the server answered, with an error status).
 * `type` is the ProblemDetails `type`, one of the contract's `ProblemType` (`invalid-code`,
 * `identity-in-use`…): branch on it, never on the title or detail, so a renamed type fails the
 * typecheck. A type the contract doesn't list (a proxy's answer) matches no branch. `retryAfter` is
 * the 429's `Retry-After`, in seconds.
 */
export class ApiError extends Error {
  readonly type: ProblemType | null
  readonly retryAfter: number | null

  constructor(
    readonly status: number,
    readonly body: unknown,
    retryAfter: string | null = null,
  ) {
    super(`API responded ${status}`)
    this.name = 'ApiError'
    const type = (body as Partial<ProblemDetails> | null)?.type
    this.type = typeof type === 'string' ? type : null
    const seconds = Number(retryAfter)
    this.retryAfter =
      retryAfter !== null && Number.isFinite(seconds) && seconds > 0 ? seconds : null
  }
}

/**
 * Unwraps an openapi-fetch result for TanStack Query: the data for any 2xx response (a 204 or an
 * empty 200 is a success with no data), otherwise an `ApiError` with the status. A network
 * failure or a timeout already throws on its own, so `useQuery` gets its error state either way.
 */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (!result.response.ok) {
    throw new ApiError(
      result.response.status,
      result.error,
      result.response.headers.get('Retry-After'),
    )
  }
  return result.data as T
}

/**
 * A request that never got an answer: no connection, or the timeout. React Native's fetch rejects
 * with a `TypeError` ("Network request failed") when it can't connect.
 */
export function isUnreachable(error: unknown): boolean {
  return error instanceof TimeoutError || error instanceof TypeError
}

/**
 * What a write that failed did on Campus Virtual, by the API's word (the web's `fateOf`; the API's
 * README, CampusPulse-ro/api#178):
 * - `made`: it was made, and only reading the page again failed. It is done: never send it again.
 * - `unknown`: nobody knows. No answer at all, a gateway's (nginx gave up, the API restarted), or
 *   Campus Virtual didn't answer the write (`mayBeWritten`; on a refusal: an earlier write of the
 *   same request went in). Look before saying it didn't happen, and before sending it again.
 * - `not`: nothing was written.
 */
export function fateOf(error: unknown): 'made' | 'unknown' | 'not' {
  if (!(error instanceof ApiError)) return 'unknown'
  const { status, type, body } = error
  if (type === 'campus-virtual-written') return 'made'
  if ((body as { mayBeWritten?: unknown } | null)?.mayBeWritten === true) return 'unknown'
  if (status < 500 || type?.startsWith('campus-virtual-')) return 'not'
  // The API's own time limit ends before a write begins; a gateway's 504 carries no problem.
  return status === 504 && type !== null ? 'not' : 'unknown'
}

/** A write that nobody can tell about without looking (`fateOf`). */
export const mayHaveHappened = (error: unknown) => fateOf(error) === 'unknown'

/**
 * A write whose answer is the page after it. Null: it was made, but the page couldn't be read
 * again, so it has to be loaded.
 */
export async function afterWrite<T>(write: () => Promise<T>): Promise<T | null> {
  try {
    return await write()
  } catch (error) {
    if (fateOf(error) !== 'made') throw error
    return null
  }
}

/** Campus Virtual itself answered with an error: that is known, and its words say why. */
export const campusVirtualRefused = (error: unknown) =>
  problemType(error) === 'campus-virtual-error'

/** Not Campus Virtual's no: it was never asked, couldn't be, or said yes. */
const NOT_ASKED = new Set<string | null>([
  'campus-virtual-written',
  'campus-virtual-not-connected',
  'campus-virtual-reconnect',
  'campus-virtual-unavailable',
])

/**
 * Whether Campus Virtual (or its rules, which the API checks) turned something down: only then may
 * the app say so. A session that ended or too many requests at once (429) isn't its doing.
 */
export const turnedDown = (error: unknown) =>
  error instanceof ApiError &&
  error.type?.startsWith('campus-virtual-') === true &&
  !NOT_ASKED.has(error.type)

/** Too many requests at once (429): when to try again (ms), else null. */
export const tooManyUntil = (error: unknown): number | null =>
  error instanceof ApiError && error.status === 429
    ? Date.now() + (error.retryAfter ?? 60) * 1000
    : null

/** The ProblemDetails `type` of an error, when the API answered with one. */
export function problemType(error: unknown): ProblemType | null {
  return error instanceof ApiError ? error.type : null
}
