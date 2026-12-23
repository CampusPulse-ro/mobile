/**
 * After a send without an answer: whether a questionnaire's or a feedback's answers arrived, by what
 * Campus Virtual shows of the student's own now, compared with right before the send (`sendOnce`).
 */
import type { components } from '@/api/schema'

export type Latest = components['schemas']['CampusVirtualQuestionnaireLatest'] | null

/**
 * A questionnaire's, by the student's latest response: one that is sent now and wasn't the one
 * before arrived; one that is begun, none, or the same as before didn't. `unknown`: Campus Virtual
 * doesn't tell. (Its list and "one is begun" don't either: when it closes, a response that was
 * never sent is listed among the sent ones.)
 */
export function questionnaireArrived(before: Latest, now: Latest): boolean | null {
  if (now === null || now.status === 'begun') return false
  if (now.status === 'unknown') return null
  if (before?.status !== 'sent') return true
  if (before.id !== null && now.id !== null) return before.id !== now.id
  // Without an id there is only the time. One that has an id now may be the same.
  return before.id === now.id ? before.at !== now.at : null
}

export interface Submitted {
  submitted: boolean
  submittedAt: string | null
}

/**
 * A feedback's: whether it was submitted, and when last (a later time is another one). For
 * anonymous answers Campus Virtual says no time, so a second one doesn't show.
 */
export function feedbackArrived(before: Submitted, now: Submitted): boolean | null {
  if (!now.submitted) return false
  if (!before.submitted) return true
  if (now.submittedAt === null) return null
  return before.submittedAt === null || Date.parse(now.submittedAt) > Date.parse(before.submittedAt)
}
