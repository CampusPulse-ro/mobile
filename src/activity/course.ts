import { stableLook, type Cls, type SubjectLook } from '@/shared/timetable/model'
import { useSubjectLooks } from '@/timetable/hooks'

/** A Campus Virtual course as the API names it. */
export type CourseRef = { id: number; shortName: string; fullName: string }

export type CourseLook = SubjectLook & { short: string; name: string }

/** A short code for a course (the web's): `S1-L-AC-CTIEN4-DSA` → `DSA`, else its initials. */
export function shortCodeOf(course: { shortName: string; fullName: string }): string {
  const last = course.shortName.split('-').pop() ?? ''
  if (/^[A-Z][A-Z0-9]{1,5}$/.test(last)) return last
  const initials = course.fullName
    .split(/\s+/)
    .filter((word) => word.length > 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')
  return initials.slice(0, 4) || course.shortName.slice(0, 4)
}

const NO_CLASSES: Cls[] = []

/**
 * How a course is drawn: as its timetable subject (same colour and shape as on Week) when the
 * student takes a subject with its code, else a colour and shape its code hashes to.
 */
export function useCourseLook(
  course: { shortName: string; fullName: string; code?: { code: string | null } } | null,
): CourseLook | null {
  const looks = useSubjectLooks(NO_CLASSES)
  if (!course) return null
  // The API's parsed code when it has one (`S1-L-AC-CTIEN4-DSA` → `DSA`).
  const short = course.code?.code ?? shortCodeOf(course)
  return { short, name: course.fullName, ...(looks.get(short) ?? stableLook(short)) }
}
