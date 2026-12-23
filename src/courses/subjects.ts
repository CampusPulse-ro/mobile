import type { Cls } from '@/shared/timetable/model'

/** Each subject's next class, in the order they come: `coming` is sorted, soonest first. */
export function nextOfEach(coming: Cls[]): Cls[] {
  const seen = new Set<string>()
  return coming.filter(({ o }) => {
    if (seen.has(o.subjectId)) return false
    seen.add(o.subjectId)
    return true
  })
}
