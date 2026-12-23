import { campusVirtualRefused, mayHaveHappened } from './http'

/** When to look for a write that had no answer (ms, each after the look before it). */
export const LOOK_AFTER = [1500, 4000, 8000]
export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * How a send went: `done` (it is there), `missing` (no answer, and not there after about 14 s: it
 * may still arrive, so the next send looks first), `untold` (no answer, and Campus Virtual doesn't
 * show whether it is there: only the student can decide to send it again), `unknown` (no answer, and
 * it couldn't be looked up), `unread` (nothing was sent, because what is there now couldn't be read),
 * `earlier` (nothing was sent: the one before this, with something else in it, has arrived after all).
 */
export type Sent = 'done' | 'missing' | 'untold' | 'unknown' | 'unread' | 'earlier'

/** How many of the student's own Campus Virtual has. */
export interface Counted {
  count: number
  /** One more wouldn't show in `count` (anonymous answers, ones it doesn't list). */
  blind?: boolean
  /**
   * Whether one is begun and not sent (answers saved page by page). Sending ends it, so begun before
   * and not after means that it was sent. One that was never begun says nothing: its only page goes
   * with the send.
   */
  open?: boolean
}

/** Sends without an answer, by what they are for: how many there were before, and what went. */
const unanswered = new Map<string, { before: Counted; what: string; untold?: boolean }>()

/** Whether what was sent is there, by what there was before it. */
const arrived = (before: Counted, now: Counted) =>
  now.count > before.count || (before.open === true && now.open === false)

/** A page was saved since: that begins a new one, so "still begun" says nothing about the last send. */
export function begunAnew(key: string) {
  const last = unanswered.get(key)
  if (last) last.before = { ...last.before, open: undefined }
}

/** Whether the last send had no answer and nobody can tell: another could be there twice. */
export const leftUntold = (key: string) => unanswered.get(key)?.untold === true

/** Sign-out: nothing of this student's is looked for any more. */
export const forgetSends = () => unanswered.clear()

/**
 * Sends something that can't be taken back and must never be there twice (an entry, a response).
 * `count` reads how many of the student's own Campus Virtual has: right before it goes, never from
 * a stored copy, and again when no answer comes, where one more means that it arrived. After a send
 * without an answer the next one looks first, also when the student left and came back. `what` is
 * what is being sent, to tell a second try from something new. `onLook`: no answer came, and it is
 * looked for now. A refusal is thrown.
 */
export async function sendOnce(
  key: string,
  what: string,
  count: () => Promise<Counted>,
  post: () => Promise<unknown>,
  onLook?: () => void,
): Promise<Sent> {
  const last = unanswered.get(key)
  let before: Counted
  try {
    const now = await count()
    if (last && arrived(last.before, now)) {
      unanswered.delete(key)
      return last.what === what ? 'done' : 'earlier'
    }
    before = now
  } catch {
    return last ? 'unknown' : 'unread'
  }
  try {
    await post()
    unanswered.delete(key)
    return 'done'
  } catch (error) {
    if (!mayHaveHappened(error)) throw error
    unanswered.set(key, { before, what })
    onLook?.()
    let seen: Counted | null = null
    // Campus Virtual's own error is an answer; else what is still on its way gets some time.
    for (const pause of campusVirtualRefused(error) ? [0] : LOOK_AFTER) {
      await wait(pause)
      try {
        seen = await count()
        if (arrived(before, seen)) {
          unanswered.delete(key)
          return 'done'
        }
      } catch {
        seen = null
      }
    }
    if (campusVirtualRefused(error)) throw error
    if (seen === null) return 'unknown'
    // Still begun: it wasn't sent, also where Campus Virtual shows nothing afterwards.
    if (!seen.blind || (before.open === true && seen.open === true)) return 'missing'
    unanswered.set(key, { before, what, untold: true })
    return 'untold'
  }
}
