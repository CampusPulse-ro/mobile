import { useTranslation } from 'react-i18next'

import { useDueItems } from '@/deadlines/useDueItems'
import { isOpen, type DueItem } from '@/deadlines/items'
import { useDueLabel, useRelativeDue } from '@/i18n/due'
import type { Cls } from '@/shared/timetable/model'
import { useSettings } from '@/timetable/api'
import { useNow } from '@/timetable/classes'

import { useClassLine, useComingClasses } from './classes'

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
  const relative = useRelativeDue()
  const label = useDueLabel()
  const now = useNow().getTime()
  const settings = useSettings()
  const classes = useComingClasses()
  const classLine = useClassLine()
  const { items } = useDueItems()

  const nextClass = (course: { id: number; code: { code: string | null } }): Cls | null =>
    classes.find(
      ({ o }) =>
        courseIdOf(o.campusVirtualUrl) === course.id ||
        (course.code.code !== null && o.shortName === course.code.code),
    ) ?? null

  const nextDue = (courseId: number): DueItem | null =>
    items.find(
      (item) => isOpen(item) && item.source === 'cv' && item.deadline.course?.id === courseId,
    ) ?? null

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
