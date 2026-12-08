/**
 * The rows of Deadlines and Today's "Due soon" (the web's `activities/items.ts`): Campus
 * Virtual's deadlines and the student's own in one list, and the groups D sorts them into.
 */
import type { Deadline } from '@/campusVirtual/api'
import { daysFrom, weekdayIndex } from '@/shared/timetable/dates'
import { campusToday } from '@/timetable/dates'

import type { ManualDeadline } from './manual'

/**
 * One row: a Campus Virtual deadline or one of the student's own. Campus Virtual's leave its
 * timeline once done (handed in, attempted), so only the student's own can be ticked off here.
 */
export type DueItem =
  | {
      source: 'cv'
      /** Unique per row: an activity can have two dates (a quiz opening and closing). */
      key: string
      title: string
      dueAt: number
      done: false
      /** An assignment past its cut-off: nothing can be handed in there any more. */
      closed: boolean
      deadline: Deadline
    }
  | {
      source: 'own'
      key: string
      title: string
      dueAt: number
      done: boolean
      deadline: ManualDeadline
    }

/**
 * Both lists as rows, soonest first. Either may be missing (not loaded, not connected). `cutoffs`
 * (by course module id) are the assignments' cut-offs, from the assignments list.
 */
export function mergeDue(
  own: ManualDeadline[] | undefined,
  cv: Deadline[] | undefined,
  { cutoffs, now }: { cutoffs?: Map<number, number>; now: number },
): DueItem[] {
  const items: DueItem[] = [
    ...(own ?? []).map((deadline): DueItem => ({
      source: 'own',
      key: `own:${deadline.id}`,
      title: deadline.title,
      dueAt: Date.parse(deadline.dueAt),
      done: deadline.done,
      deadline,
    })),
    ...(cv ?? []).map((deadline): DueItem => {
      const cutoff =
        deadline.module === 'assign' && deadline.cmid !== null
          ? cutoffs?.get(deadline.cmid)
          : undefined
      return {
        source: 'cv',
        key: `cv:${deadline.id}`,
        title: deadline.activityName || deadline.name,
        dueAt: deadline.dueAt,
        done: false,
        closed: cutoff !== undefined && cutoff < now,
        deadline,
      }
    }),
  ]
  return items.sort((a, b) => a.dueAt - b.dueAt || a.key.localeCompare(b.key))
}

export type Bucket = 'overdue' | 'today' | 'tomorrow' | 'thisWeek' | 'later'
export const buckets: readonly Bucket[] = ['overdue', 'today', 'tomorrow', 'thisWeek', 'later']

/** Which group a deadline that isn't done goes in, by the campus calendar (weeks end on Sunday). */
export function bucketOf(dueAt: number, now: number): Bucket {
  if (dueAt < now) return 'overdue'
  const today = campusToday(new Date(now))
  const days = daysFrom(today, campusToday(new Date(dueAt)))
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  // The rest of this week, up to Sunday (weekdayIndex: 0 = Monday … 6 = Sunday).
  if (days <= 6 - weekdayIndex(today)) return 'thisWeek'
  return 'later'
}

/** Still to do: not ticked off, and not a Campus Virtual assignment past its cut-off. */
export const isOpen = (item: DueItem) => !item.done && !(item.source === 'cv' && item.closed)
