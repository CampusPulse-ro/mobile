import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useDueItems } from '@/deadlines/useDueItems'
import { isOpen, type DueItem } from '@/deadlines/items'
import { useDueLabel, useRelativeDue } from '@/i18n/due'
import { useDateTimeFormat } from '@/i18n/format'
import { useMyTimetable, useSettings, type Occurrence } from '@/timetable/api'
import { addDays, campusInstant, campusToday } from '@/timetable/dates'
import { useNow } from '@/timetable/classes'

/** The course id in a Campus Virtual course link (`…/course/view.php?id=123`). */
function courseIdOf(url: string | null | undefined): number | null {
  const match = url ? /[?&]id=(\d+)/.exec(url) : null
  return match ? Number(match[1]) : null
}

/**
 * What a course wants next (the web's card facts): its next class from the student's timetable
 * (matched by the subject's Campus Virtual link, else its code) and the next thing due there.
 */
export function useCourseFacts() {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const relative = useRelativeDue()
  const label = useDueLabel()
  const now = useNow().getTime()
  const today = campusToday(new Date(now))
  const settings = useSettings()
  const timetable = useMyTimetable(today, addDays(today, 13), {
    enabled: Boolean(settings.data?.studyGroup),
  })
  const { items } = useDueItems()

  const classes = useMemo(() => {
    const upcoming = (timetable.data?.occurrences ?? [])
      .map((o) => ({ o, end: campusInstant(o.date, o.endsAt).getTime() }))
      .filter(({ end }) => end > now)
      .sort((a, b) => a.end - b.end)
      .map(({ o }) => o)
    return upcoming
  }, [timetable.data, now])

  const nextClass = (course: { id: number; code: { code: string | null } }): Occurrence | null =>
    classes.find(
      (o) =>
        courseIdOf(o.campusVirtualUrl) === course.id ||
        (course.code.code !== null && o.shortName === course.code.code),
    ) ?? null

  const nextDue = (courseId: number): DueItem | null =>
    items.find(
      (item) => isOpen(item) && item.source === 'cv' && item.deadline.course?.id === courseId,
    ) ?? null

  /** "Mon 08:00, lab in B419"; "Now, lab in B419, until 10:00". */
  const classLine = (o: Occurrence) => {
    const start = campusInstant(o.date, o.startsAt).getTime()
    const kind = o.kinds[0] ? t(`classKind.${o.kinds[0]}`).toLowerCase() : ''
    if (start <= now) {
      const end = format.time(campusInstant(o.date, o.endsAt))
      return o.room
        ? t('courses.classNow', { kind, room: o.room, end })
        : t('courses.classNowNoRoom', { kind, end })
    }
    const day = o.date === today ? t('time.today') : format.weekdayShort(start)
    const time = format.time(start)
    return o.room
      ? t('courses.classLine', { day, time, kind, room: o.room })
      : t('courses.classLineNoRoom', { day, time, kind })
  }

  /** "Lab 2 report, in 3 days" / "…, 15 h late". */
  const dueLine = (item: DueItem) =>
    item.dueAt < now
      ? t('courses.dueLate', { name: item.title, late: relative(item.dueAt, now) })
      : t('courses.dueLine', {
          name: item.title,
          when: `${label(item.dueAt, now)} (${relative(item.dueAt, now)})`,
        })

  return {
    nextClass,
    nextDue,
    classLine,
    dueLine,
    hasTimetable: Boolean(settings.data?.studyGroup),
  }
}
