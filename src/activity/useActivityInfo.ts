import { useIsFocused } from 'expo-router'

import { useMe } from '@/auth/account'
import { useAccessEnd } from '@/campusVirtual/access'
import {
  useActivity,
  useAssignment,
  useCampusVirtualAssignments,
  useCampusVirtualCourses,
  useCampusVirtualDeadlines,
  useCampusVirtualStatus,
  useCompletion,
} from '@/campusVirtual/api'

import type { CourseRef } from './course'

/**
 * Everything the activity screen shows about one activity (`cmid`), from the API: the activity
 * itself (kind, name, description, files, dates), its timeline entry when it has one (the due
 * line), for an assignment its rules and the student's submission, and its completion. Reads go
 * out only while the connection works; a stored copy shows offline, or once the access has ended.
 */
export function useActivityInfo(cmid: number | null) {
  const me = useMe()
  const status = useCampusVirtualStatus({ enabled: me.data !== undefined })
  const connected = status.data?.connected === true
  const ended = useAccessEnd() !== null
  const activity = useActivity(cmid, { enabled: connected })
  // The deadlines are usually loaded already (the row that opened this screen came from them).
  const deadlines = useCampusVirtualDeadlines({ enabled: connected })
  const deadline =
    cmid === null ? null : (deadlines.data?.find((entry) => entry.cmid === cmid) ?? null)
  const modName = activity.data?.modName ?? deadline?.module ?? null
  const isAssignment = modName === 'assign'
  // An assignment's id isn't in the activity: it comes from the assignments list, by cmid.
  const assignments = useCampusVirtualAssignments({ enabled: connected && isAssignment })
  const ref = isAssignment ? (assignments.data?.find((a) => a.cmid === cmid) ?? null) : null
  // Campus Virtual logs that the student saw a graded one: not while another screen covers this.
  const shown = useIsFocused()
  const assignment = useAssignment(ref?.courseId ?? null, ref?.id ?? null, {
    enabled: connected && shown,
  })
  const courseId = activity.data?.courseId ?? deadline?.course?.id ?? ref?.courseId ?? null
  const completion = useCompletion(courseId, { enabled: connected })
  const state = cmid === null ? null : (completion.data?.find((c) => c.cmid === cmid) ?? null)

  // The course's names: from its timeline entry, else the courses list (by id), else the
  // assignment's course name.
  const courses = useCampusVirtualCourses({ enabled: connected && courseId !== null })
  const listed =
    courseId === null
      ? undefined
      : courses.data?.groups.flatMap((g) => g.courses).find((c) => c.id === courseId)
  const course: CourseRef | null =
    deadline?.course ??
    (listed ? { id: listed.id, shortName: listed.shortName, fullName: listed.fullName } : null) ??
    (ref ? { id: ref.courseId, shortName: '', fullName: ref.courseName } : null)
  const name = activity.data?.name ?? deadline?.activityName ?? ref?.name ?? null

  return {
    status,
    connected,
    ended,
    activity,
    deadline,
    modName,
    isAssignment,
    assignments,
    /** The assignment's place in the list, once loaded; null for other kinds or when missing. */
    ref,
    assignment,
    completion,
    /** The activity's completion state, when Campus Virtual tracks it. */
    completionState: state && state.tracking !== 'none' ? state : null,
    course,
    name,
    refetch: () =>
      Promise.all([
        status.refetch(),
        connected ? activity.refetch() : null,
        connected ? deadlines.refetch() : null,
        connected && isAssignment ? assignments.refetch() : null,
        connected && ref ? assignment.refetch() : null,
        connected && courseId !== null ? completion.refetch() : null,
      ]),
  }
}

export type ActivityInfo = ReturnType<typeof useActivityInfo>
