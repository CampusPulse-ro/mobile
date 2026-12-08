/**
 * Why connecting Campus Virtual didn't end connected, as the web's callback states
 * (`campusVirtual.callback.problems.*`): from the API's refusal, or from Moodle's answer itself.
 */
import { ApiError, isUnreachable, problemType } from '@/api/client'

export type ConnectProblem =
  | 'needs-upt'
  | 'wrong-account'
  | 'token-invalid'
  | 'malformed'
  | 'site-mismatch'
  | 'unavailable'
  | 'moodle-error'
  | 'unreachable'
  | 'not-configured'
  | 'rate-limited'
  | 'unknown'

export function connectProblem(error: unknown): ConnectProblem {
  switch (problemType(error)) {
    case 'campus-virtual-needs-upt':
      return 'needs-upt'
    case 'campus-virtual-wrong-account':
      return 'wrong-account'
    case 'campus-virtual-token-invalid':
      return 'token-invalid'
    case 'campus-virtual-unavailable':
      return 'unavailable'
    case 'campus-virtual-error':
      return 'moodle-error'
    case 'campus-virtual-not-configured':
      return 'not-configured'
  }
  if (error instanceof ApiError && error.status === 429) return 'rate-limited'
  if (isUnreachable(error)) return 'unreachable'
  return 'unknown'
}
