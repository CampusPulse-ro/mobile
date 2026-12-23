import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { hhmm, addDays } from '@/shared/timetable/dates'
import { phaseOf, toClasses, type Cls } from '@/shared/timetable/model'
import { useMyTimetable, useSettings } from '@/timetable/api'
import { useCampusNow, useTimetableText } from '@/timetable/hooks'

/** How far ahead "next class" looks: four weeks covers a break (as on the web). */
const AHEAD_DAYS = 27

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * The student's coming classes, from their timetable (today and the next four weeks), going on
 * now first. Without a group, none.
 */
export function useComingClasses(): Cls[] {
  const settings = useSettings()
  const now = useCampusNow()
  const timetable = useMyTimetable(now.date, addDays(now.date, AHEAD_DAYS), {
    enabled: Boolean(settings.data?.studyGroup),
  })
  const occurrences = timetable.data?.occurrences
  const classes = useMemo(() => toClasses(occurrences ?? []), [occurrences])
  return useMemo(() => classes.filter((c) => phaseOf(c, now) !== 'past'), [classes, now])
}

/** "Today 16:00, lab in B515" (or "Now, lab in B515, until 18:00"): a class in one line. */
export function useClassLine(): (c: Cls) => string {
  const { t } = useTranslation()
  const text = useTimetableText()
  const now = useCampusNow()
  return (c) => {
    const kind = text.kinds(c.o.kinds).toLocaleLowerCase()
    const place = text.place(c.o.room)
    return phaseOf(c, now) === 'now'
      ? t('courses.classNow', { kind, place, end: hhmm(c.end) })
      : t('courses.classLine', {
          day: capitalise(text.relativeDay(c.date, now.date)),
          time: hhmm(c.start),
          kind,
          place,
        })
  }
}
