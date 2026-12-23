/**
 * How many responses of the student's own Campus Virtual shows for sure, to tell after a send without
 * an answer whether it arrived (`sendOnce`).
 */
import type { Counted } from '@/api/once'

/**
 * A questionnaire's. Once it can't be answered any more nothing can be told: when it closes, Campus
 * Virtual lists a response that was begun and never sent among the sent ones, and no longer says
 * that one is begun. One that lists none may just not show them.
 */
export const questionnaireCount = (now: { submissions: unknown[]; canAnswer: boolean }): Counted =>
  now.canAnswer
    ? { count: now.submissions.length, blind: now.submissions.length === 0 }
    : { count: 0, blind: true }

/**
 * A feedback's: whether it was submitted, and when last (a later time is one more). For anonymous
 * answers Campus Virtual says no time, so a second one doesn't show.
 */
export function feedbackCount(now: { submitted: boolean; submittedAt: string | null }): Counted {
  const at = now.submittedAt === null ? null : Date.parse(now.submittedAt)
  return { count: now.submitted ? (at ?? 1) : 0, blind: now.submitted && at === null }
}
