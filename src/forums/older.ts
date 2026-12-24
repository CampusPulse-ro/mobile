import type { Announcements } from './api'

/** What the API's announcements hold at most: in all, and of one course (its forum's latest page). */
const IN_ALL = 50
const PER_COURSE = 20

/**
 * Whether Campus Virtual has announcements older than the ones listed: the API says so. A copy from
 * an API that doesn't yet may have older ones when it stops at one of its limits.
 */
export function hasOlder(list: {
  hasOlder?: Announcements['hasOlder']
  items: readonly { courseId: number }[]
}): boolean {
  if (list.hasOlder !== undefined) return list.hasOlder
  if (list.items.length >= IN_ALL) return true
  const perCourse = new Map<number, number>()
  for (const { courseId } of list.items) perCourse.set(courseId, (perCourse.get(courseId) ?? 0) + 1)
  return Math.max(0, ...perCourse.values()) >= PER_COURSE
}
