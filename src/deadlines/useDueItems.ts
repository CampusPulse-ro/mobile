import { useMemo } from 'react'

import { useCampusVirtualAssignments, useCampusVirtualCourses } from '@/campusVirtual/api'
import { oldestOf } from '@/components/SavedNotice'
import { useNow } from '@/timetable/classes'

import { useDeadlines } from './api'
import { mergeDue, pastAssignments } from './items'
import { useManualDeadlines } from './manual'

/**
 * Deadlines' and Today's rows: the student's own and Campus Virtual's. For Campus Virtual's
 * assignments it also reads their rules from the assignments list (the cut-off and the extension).
 * It never reads an assignment's detail: Campus Virtual logs that as the student viewing its
 * feedback, and a list mustn't log views of assignments the student didn't open. `past` also gives
 * the assignments the timeline has dropped (`ended`, Deadlines' Past). Nothing saved from Campus
 * Virtual shows once the student disconnected it.
 */
export function useDueItems({ past = false }: { past?: boolean } = {}) {
  const now = useNow().getTime()
  const own = useManualDeadlines()
  const cv = useDeadlines()
  const usable = cv.data !== undefined
  // Nothing is asked once the access has ended: only what was saved shows.
  const asks = usable && cv.line !== 'expired'
  const anyAssignment = cv.data?.some((deadline) => deadline.module === 'assign') ?? false
  const list = useCampusVirtualAssignments({ enabled: asks && (anyAssignment || past) })
  const assignments = useMemo(
    () => new Map((list.data ?? []).map((assignment) => [assignment.cmid, assignment])),
    [list.data],
  )
  const courseList = useCampusVirtualCourses({ enabled: asks && past })
  const courses = useMemo(
    () =>
      new Map(
        (courseList.data?.groups ?? []).flatMap((g) => g.courses).map((c) => [c.id, c] as const),
      ),
    [courseList.data],
  )
  const items = mergeDue(own.data, cv.data, { assignments, now })
  const listed = new Set(
    items.flatMap((item) =>
      item.source === 'cv' && item.deadline.cmid !== null ? [item.deadline.cmid] : [],
    ),
  )
  const ended = past && usable ? pastAssignments(list.data, listed, courses, now) : []
  // Both lists as one, as old as the older of them.
  const copy = cv.query ? oldestOf(own, cv.query) : oldestOf(own)
  return { items, ended, own, cv, now, copy }
}
