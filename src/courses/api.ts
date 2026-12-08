/**
 * The student's Campus Virtual courses through CampusPulse's API: the list, a course's page
 * (detail, contents, grades), search, re-tagging a section, and the visit that clears "new".
 * Every key is under `campusVirtual`, so a new connection drops them and the offline cache keeps
 * the last answers.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, ApiError, unwrap } from '@/api/client'
import type { components } from '@/api/schema'
import { useCampusVirtualStatus } from '@/campusVirtual/api'

type Schemas = components['schemas']
export type CourseList = Schemas['CampusVirtualCourseList']
export type CourseGroup = Schemas['CampusVirtualCourseGroup']
export type CourseSummary = Schemas['CampusVirtualCourseSummary']
export type CourseCode = Schemas['CampusVirtualCourseCode']
export type CourseDetail = Schemas['CampusVirtualCourseDetail']
export type StaffMember = Schemas['CampusVirtualStaffMember']
export type Contents = Schemas['CampusVirtualContents']
export type Section = Schemas['CampusVirtualSection']
export type Item = Schemas['CampusVirtualItem']
export type Part = Schemas['CampusVirtualPart']
export type Grades = Schemas['CampusVirtualGrades']
export type GradeCategory = Schemas['CampusVirtualGradeCategory']
export type GradeItem = Schemas['CampusVirtualGradeItem']
export type GradeValue = Schemas['CampusVirtualGradeValue']
export type SearchResult = Schemas['CampusVirtualSearchResult']
export type PersonDetail = Schemas['ChatPersonDetail']

export const courseListKey = ['campusVirtual', 'courses'] as const
export const courseKey = (id: number) => ['campusVirtual', 'course', id] as const
export const contentsKey = (id: number) => ['campusVirtual', 'contents', id] as const
export const gradesKey = (id: number) => ['campusVirtual', 'grades', id] as const

/** Refusals don't change by asking again; a failure on the way gets one more try. */
const retryOnce = (count: number, error: Error) =>
  count < 1 &&
  !(error instanceof ApiError && (error.status < 500 || error.type === 'campus-virtual-error'))

/** Whether the API has a working connection: the course queries ask only then. */
export function useConnected() {
  const status = useCampusVirtualStatus()
  return { status, connected: status.data?.connected === true }
}

export function useCourseList({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: courseListKey,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/campus-virtual/courses', { signal })),
    enabled,
    staleTime: 10 * 60_000,
    retry: retryOnce,
  })
}

export function useCourse(id: number, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: courseKey(id),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/courses/{courseId}', {
          params: { path: { courseId: id } },
          signal,
        }),
      ),
    enabled,
    staleTime: 10 * 60_000,
    retry: retryOnce,
  })
}

export function useContents(id: number, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: contentsKey(id),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/courses/{courseId}/contents', {
          params: { path: { courseId: id } },
          signal,
        }),
      ),
    enabled,
    staleTime: 2 * 60_000,
    retry: retryOnce,
  })
}

export function useGrades(id: number, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: gradesKey(id),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/courses/{courseId}/grades', {
          params: { path: { courseId: id } },
          signal,
        }),
      ),
    enabled,
    staleTime: 5 * 60_000,
    retry: retryOnce,
  })
}

/** Search over every course, its sections, activities and files (at least 2 characters). */
export function useSearch(q: string, { enabled = true }: { enabled?: boolean } = {}) {
  const query = q.trim()
  return useQuery({
    queryKey: ['campusVirtual', 'search', query] as const,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/search', { params: { query: { q: query } }, signal }),
      ),
    enabled: enabled && query.length >= 2,
    staleTime: 60_000,
    // The previous results stay while the next ones load.
    placeholderData: keepPreviousData,
    retry: retryOnce,
  })
}

/** Records the student's visit: what was new until now stops being new next time. */
export async function recordVisit(courseId: number): Promise<void> {
  await api
    .POST('/me/campus-virtual/courses/{courseId}/visits', { params: { path: { courseId } } })
    .catch(() => undefined)
}

/**
 * Says what a section is (Course, Lab…), or resets it (`null`): only for this student, kept on
 * our server. The page shows it at once; the API's grouping replaces it.
 */
export function useSetSectionPart(courseId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ sectionId, part }: { sectionId: number; part: Part | null }) =>
      unwrap(
        await api.PUT('/me/campus-virtual/courses/{courseId}/section-parts', {
          params: { path: { courseId } },
          body: { parts: { [String(sectionId)]: (part ?? 'other') as Part } },
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: contentsKey(courseId) }),
  })
}

/** A person on the staff: their courses with the student, a work address when found. */
export function usePerson(userId: number | null) {
  return useQuery({
    queryKey: ['campusVirtual', 'person', userId ?? 0] as const,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/people/{userId}', {
          params: { path: { userId: userId ?? 0 } },
          signal,
        }),
      ),
    enabled: userId !== null,
    staleTime: 10 * 60_000,
    retry: retryOnce,
  })
}
