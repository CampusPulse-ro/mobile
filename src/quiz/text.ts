import { useTranslation } from 'react-i18next'

import type { IconName } from '@/components/Icon'
import { currentLanguage } from '@/i18n'
import { color } from '@/theme'

import type { QuestionState } from './api'

/** "8 min 41 s", "1 h 5 min": how long an attempt took. */
export function useDuration() {
  const { t } = useTranslation()
  return (ms: number) => {
    const seconds = Math.max(0, Math.round(ms / 1000))
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    const s = seconds % 60
    if (h) return t('quiz.duration.hm', { h, m })
    if (m) return s ? t('quiz.duration.ms', { m, s }) : t('quiz.duration.m', { m })
    return t('quiz.duration.s', { s })
  }
}

/** A grade or a mark in the app's language ("7.5", "7,5"). */
export const num = (value: number) =>
  value.toLocaleString(currentLanguage(), { maximumFractionDigits: 2 })

/** How a question went, as an icon and a colour beside its words (never colour alone). */
export const STATE_LOOK: Record<QuestionState, { icon: IconName; tint: string }> = {
  correct: { icon: 'checkCircle', tint: color.success },
  partial: { icon: 'checkCircle', tint: color.tertiary },
  incorrect: { icon: 'close', tint: color.error },
  needsGrading: { icon: 'hourglassTop', tint: color.onSurfaceVariant },
  notAnswered: { icon: 'radioButtonUnchecked', tint: color.onSurfaceVariant },
  answered: { icon: 'radioButtonChecked', tint: color.primary },
  info: { icon: 'info', tint: color.onSurfaceVariant },
}
