import { campusVirtualRefused, mayHaveHappened, problemType } from './http'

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
}

/** How to see whether one arrived: what Campus Virtual shows of it now, compared with before. */
export interface Look<S> {
  /** Read fresh, never from a stored copy. */
  read: () => Promise<S>
  /** Whether one was sent in between; null when Campus Virtual doesn't tell. */
  arrived(before: S, now: S): boolean | null
}

/** By how many there are: one more means that it arrived. */
export const byCount = (read: () => Promise<Counted>): Look<Counted> => ({
  read,
  arrived: (before, now) => now.count > before.count || (now.blind ? null : false),
})

/** A send without an answer: what there was before it, and what went. */
interface Unanswered {
  before: unknown
  what: string
  untold?: boolean
}
const unanswered = new Map<string, Unanswered>()

/** Whether the last send had no answer and nobody can tell: another could be there twice. */
export const leftUntold = (key: string) => unanswered.get(key)?.untold === true

/** One from before the app was closed: the next send looks for it first. */
export function recallSend(key: string, sent: Unanswered) {
  if (!unanswered.has(key)) unanswered.set(key, sent)
}

/** Sign-out: nothing of this student's is looked for any more. */
export const forgetSends = () => unanswered.clear()

/**
 * Sends something that can't be taken back and must never be there twice (an entry, a response).
 * `look` sees what of the student's own Campus Virtual has: right before it goes, and again when no
 * answer comes. After a send without an answer the next one looks first, also when the student left
 * and came back. `what` is what is being sent, to tell a second try from something new. `post` gets
 * what there was before. `onLook`: no answer came, and it is looked for now. A refusal is thrown;
 * `campus-virtual-written` (it is there, only the page after it couldn't be read) isn't one.
 */
export async function sendOnce<S>(
  key: string,
  what: string,
  look: Look<S>,
  post: (before: S) => Promise<unknown>,
  onLook?: () => void,
): Promise<Sent> {
  const last = unanswered.get(key)
  let before: S
  try {
    const now = await look.read()
    if (last && look.arrived(last.before as S, now)) {
      unanswered.delete(key)
      return last.what === what ? 'done' : 'earlier'
    }
    before = now
  } catch {
    return last ? 'unknown' : 'unread'
  }
  try {
    await post(before)
    unanswered.delete(key)
    return 'done'
  } catch (error) {
    if (problemType(error) === 'campus-virtual-written') {
      unanswered.delete(key)
      return 'done'
    }
    if (!mayHaveHappened(error)) throw error
    unanswered.set(key, { before, what })
    onLook?.()
    // Whether it is there; undefined: it couldn't be looked up.
    let seen: boolean | null | undefined
    // Campus Virtual's own error is an answer; else what is still on its way gets some time.
    for (const pause of campusVirtualRefused(error) ? [0] : LOOK_AFTER) {
      await wait(pause)
      try {
        seen = look.arrived(before, await look.read())
        if (seen) {
          unanswered.delete(key)
          return 'done'
        }
      } catch {
        seen = undefined
      }
    }
    if (campusVirtualRefused(error)) throw error
    if (seen === undefined) return 'unknown'
    if (seen === false) return 'missing'
    unanswered.set(key, { before, what, untold: true })
    return 'untold'
  }
}
