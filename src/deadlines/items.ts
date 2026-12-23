/**
 * The rows of Deadlines and Today's "Due soon" (the web's `activities/items.ts`): Campus
 * Virtual's deadlines and the student's own in one list, and the groups D sorts them into.
 */
import type { CvAssignment, Deadline } from '@/campusVirtual/api'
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
      /** `dueAt` is the student's extension, not the assignment's own date. */
      extended: boolean
      /** Gone from the timeline (handed in, or over): only its date is known, never "late". */
      ended?: boolean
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

const msOf = (date: string | null | undefined) => (date ? Date.parse(date) : null)

/**
 * Both lists as rows, soonest first. Either may be missing (not loaded, not connected). An
 * assignment's rules (`assignments`, by course module id) say when its cut-off is. A row counts to
 * the student's extension when the API knows it (`extensionDue` on the timeline's entry, else on
 * the assignments list: remembered by the server from the student's own opens).
 */
export function mergeDue(
  own: ManualDeadline[] | undefined,
  cv: Deadline[] | undefined,
  { assignments, now }: { assignments?: ReadonlyMap<number, CvAssignment>; now: number },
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
      const rules =
        deadline.module === 'assign' && deadline.cmid !== null
          ? assignments?.get(deadline.cmid)
          : undefined
      const cutoff = msOf(rules?.cutoffAt)
      const extension = msOf(deadline.extensionDue ?? rules?.extensionDue)
      const extended = extension !== null && extension > deadline.dueAt
      return {
        source: 'cv',
        key: `cv:${deadline.id}`,
        title: deadline.activityName || deadline.name,
        dueAt: extended ? extension : deadline.dueAt,
        done: false,
        closed: cutoff !== null && cutoff < now && !(extended && extension > now),
        extended,
        deadline,
      }
    }),
  ]
  return items.sort((a, b) => a.dueAt - b.dueAt || a.key.localeCompare(b.key))
}

/**
 * Assignments whose due date has passed and that Campus Virtual's timeline no longer lists
 * (handed in, or nothing left to do there), from the assignments list alone (the web's): never
 * their detail, whose read Campus Virtual logs as the student viewing the feedback. `listed`:
 * course module ids already shown; `courses`: the student's, by id, for each row's code and shape.
 */
export function pastAssignments(
  assignments: CvAssignment[] | undefined,
  listed: ReadonlySet<number>,
  courses: ReadonlyMap<number, { id: number; shortName: string; fullName: string }>,
  now: number,
): DueItem[] {
  return (assignments ?? []).flatMap((assignment): DueItem[] => {
    const dueAt = msOf(assignment.dueAt)
    const extension = msOf(assignment.extensionDue)
    if (dueAt === null || dueAt >= now || listed.has(assignment.cmid)) return []
    // An extension still running: it isn't past yet.
    if (extension !== null && extension >= now) return []
    return [
      {
        source: 'cv',
        key: `cvpast:${assignment.cmid}`,
        title: assignment.name,
        dueAt,
        done: false,
        closed: false,
        extended: false,
        ended: true,
        deadline: {
          id: -assignment.cmid,
          name: assignment.name,
          activityName: assignment.name,
          module: 'assign',
          cmid: assignment.cmid,
          eventType: 'due',
          dueAt,
          extensionDue: assignment.extensionDue,
          overdue: false,
          url: null,
          course: courses.get(assignment.courseId) ?? {
            id: assignment.courseId,
            shortName: '',
            fullName: assignment.courseName,
          },
          actionName: null,
        },
      },
    ]
  })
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

/**
 * Today's few rows: what comes next, with the latest overdue one first. More overdue ones show only
 * when nothing comes, so work left undone for weeks doesn't push the next deadline out.
 */
export function dueSoon(items: DueItem[], now: number, count = 3): DueItem[] {
  const open = items.filter(isOpen)
  const ahead = open.filter((item) => item.dueAt >= now)
  const late = open.filter((item) => item.dueAt < now)
  const room = Math.max(1, count - ahead.length)
  return [...late.slice(-room), ...ahead].slice(0, count)
}

/**
 * Late ones shown on Deadlines before "Show all": an assignment without a cut-off stays late for
 * good, and a semester of them would hide what is due next (the web's rule too).
 */
const LATE_SHOWN = 3

/** The late ones, the last to pass first, and how many of them "Show all" would add. */
export function lateFirst(late: DueItem[], all: boolean): { shown: DueItem[]; more: number } {
  const newest = [...late].sort((a, b) => b.dueAt - a.dueAt)
  return {
    shown: all ? newest : newest.slice(0, LATE_SHOWN),
    more: Math.max(0, newest.length - LATE_SHOWN),
  }
}

/** Still to do: not ticked off, and not a Campus Virtual assignment past its cut-off. */
export const isOpen = (item: DueItem) => !item.done && !(item.source === 'cv' && item.closed)

/**
 * The one item to name for a course: what is due next, else the newest late one. An assignment
 * without a cut-off stays late for good, so late work never stands before what is still to come.
 * `items`: soonest first.
 */
export function nextDueOf(items: DueItem[], courseId: number, now: number): DueItem | null {
  const open = items.filter(
    (item) => isOpen(item) && item.source === 'cv' && item.deadline.course?.id === courseId,
  )
  return open.find((item) => item.dueAt >= now) ?? open.at(-1) ?? null
}
