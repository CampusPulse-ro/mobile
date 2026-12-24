/** What the API's announcements hold at most: in all, and of one course (its forum's latest page). */
const IN_ALL = 50
const PER_COURSE = 20

/** Whether there may be announcements older than these: the list stops at one of its limits. */
export function hasOlder(items: readonly { courseId: number }[]): boolean {
  if (items.length >= IN_ALL) return true
  const perCourse = new Map<number, number>()
  for (const { courseId } of items) perCourse.set(courseId, (perCourse.get(courseId) ?? 0) + 1)
  return Math.max(0, ...perCourse.values()) >= PER_COURSE
}
