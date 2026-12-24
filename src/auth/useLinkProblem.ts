import { useTranslation } from 'react-i18next'

import { ApiError, isUnreachable, problemType } from '@/api/client'

import { waitMinutes } from './CodeFlow'

/** Why UPT wasn't linked, in words: Profile's banner, and the screen with the code. */
export function useLinkProblem() {
  const { t } = useTranslation()
  /** Null for what isn't about the link itself. */
  const about = (error: unknown): string | null => {
    const kind = problemType(error)
    if (kind === 'identity-in-use') return t('account.identityInUse')
    if (kind === 'already-linked') return t('account.alreadyLinked')
    if (kind === 'microsoft-token-invalid') return t('account.uptRefused')
    if (kind === 'microsoft-unavailable') return t('account.uptUnavailable')
    return null
  }
  const problem = (error: unknown): string => {
    const own = about(error)
    if (own) return own
    if (error instanceof ApiError && error.status === 503) return t('account.uptUnavailable')
    if (error instanceof ApiError && error.status === 429)
      return t('account.wait', { minutes: waitMinutes(error) })
    if (error instanceof ApiError) return t('api.serverError')
    return isUnreachable(error) ? t('api.unreachable') : t('account.linkFailed')
  }
  return { about, problem }
}
