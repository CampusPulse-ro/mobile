import { useTranslation } from 'react-i18next'

import { useDueLabel } from '@/i18n/due'

/** "Just now", "5 min ago", "2 h ago", then "Yesterday, 21:40", "Thu, 11:00", "Tue 1 Dec, 23:59". */
export function useAgo() {
  const { t } = useTranslation()
  const label = useDueLabel()
  return (at: string | null, now: number) => {
    if (!at) return ''
    const time = Date.parse(at)
    const minutes = Math.round((now - time) / 60_000)
    // The clock moves in steps, so something just posted can look a little in the future.
    if (minutes < 1) return t('forum.justNow')
    if (minutes < 60) return t('forum.minutesAgo', { count: minutes })
    if (minutes < 12 * 60) return t('forum.hoursAgo', { count: Math.round(minutes / 60) })
    return label(time, now)
  }
}
