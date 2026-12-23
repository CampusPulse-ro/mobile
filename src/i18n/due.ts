import { useTranslation } from 'react-i18next'

import { daysFrom } from '@/shared/timetable/dates'
import { campusToday } from '@/timetable/dates'

import { useDateTimeFormat } from './format'

/** The campus date of an instant, `YYYY-MM-DD`. */
const dayOf = (ms: number) => campusToday(new Date(ms))

/** "in 3 h", "in 2 days", "15 h late": how long until (or since) it was due (the web's). */
export function useRelativeDue() {
  const { t } = useTranslation()
  return (dueAt: number, now: number) => {
    const minutes = Math.round((dueAt - now) / 60_000)
    const abs = Math.abs(minutes)
    const late = minutes < 0
    if (abs < 60) return t(late ? 'due.minutesLate' : 'due.inMinutes', { count: Math.max(abs, 1) })
    if (abs < 48 * 60)
      return t(late ? 'due.hoursLate' : 'due.inHours', { count: Math.round(abs / 60) })
    return t(late ? 'due.daysLate' : 'due.inDays', { count: Math.round(abs / 1440) })
  }
}

/**
 * "Today, 18:00", "Thu, 11:00" within a week, else "Tue 1 Dec, 23:59" (with the year when it's
 * far off in another one): campus time, as the web's. `dated`: always with its date, for a row with no
 * "in 3 days" above it.
 */
export function useDueLabel() {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  return (dueAt: number, now: number, dated = false) => {
    const days = daysFrom(dayOf(now), dayOf(dueAt))
    const time = format.time(dueAt)
    if (days === 0) return t('due.today', { time })
    if (days === 1) return t('due.tomorrow', { time })
    if (days === -1) return t('due.yesterday', { time })
    // The year only when the date alone could be read wrong (4 January, seen in December, can't).
    const sameYear = Math.abs(days) < 180 || dayOf(dueAt).slice(0, 4) === dayOf(now).slice(0, 4)
    const day =
      Math.abs(days) < 7 && !dated
        ? format.custom(dueAt, { weekday: 'short' })
        : format.custom(dueAt, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            ...(sameYear ? {} : { year: 'numeric' }),
          })
    return t('due.on', { day, time })
  }
}
