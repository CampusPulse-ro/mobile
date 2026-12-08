import { createContext, useContext } from 'react'

/** The course whose page this is, for rows deep inside it (a file saved from here counts under it). */
export const CourseIdContext = createContext<number | null>(null)

export function useCourseId(): number | null {
  return useContext(CourseIdContext)
}
