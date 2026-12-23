/**
 * Campus Virtual through CampusPulse's API (CampusPulse-ro/api#86): the API keeps each student's
 * Campus Virtual token, encrypted, and calls Campus Virtual for every client. The phone never
 * holds a token: it hands Moodle's answer to `PUT /me/campus-virtual` once and forgets it, and
 * every read and write is a `/me/campus-virtual/…` call.
 */
import { useQuery } from '@tanstack/react-query'
import { File } from 'expo-file-system'

import { afterWrite, api, ApiError, problemType, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { apiBase } from '@/config'

type Schemas = components['schemas']
export type CampusVirtualStatus = Schemas['CampusVirtualStatus']
export type CvAssignment = Schemas['CampusVirtualAssignment']
export type CvSubmission = Schemas['CampusVirtualSubmission']
export type CvAssignmentDetail = Schemas['CampusVirtualAssignmentDetail']
export type CvNotEditable = Schemas['CampusVirtualNotEditable']
export type CvSubmittedFile = Schemas['CampusVirtualSubmittedFile']
export type CvActivity = Schemas['CampusVirtualActivity']
export type CvCompletion = Schemas['CampusVirtualCompletion']
export type CvFileRef = Schemas['CampusVirtualFileRef']
export type CvInputProblem = Schemas['CampusVirtualInputProblem']

/** A Campus Virtual deadline as the app shows it: `dueAt` in ms, the rest as the API says. */
export type Deadline = Omit<Schemas['CampusVirtualDeadline'], 'dueAt'> & { dueAt: number }

export const statusKey = ['campusVirtual', 'status'] as const
export const deadlinesKey = ['campusVirtual', 'deadlines'] as const
export const assignmentsKey = ['campusVirtual', 'assignments'] as const
export const assignmentKey = (courseId: number, assignmentId: number) =>
  ['campusVirtual', 'assignment', courseId, assignmentId] as const
export const activityKey = (cmid: number) => ['campusVirtual', 'activity', cmid] as const
export const completionKey = (courseId: number) =>
  ['campusVirtual', 'completion', courseId] as const
export const coursesKey = ['campusVirtual', 'courses'] as const

/**
 * A refused request isn't asked again (the API's 4xx answers and Moodle's own errors don't change
 * by asking: not connected, access expired, no such record); a failure on the way gets one more try.
 */
export function retryOnce(failureCount: number, error: Error): boolean {
  const final =
    error instanceof ApiError && (error.status < 500 || error.type === 'campus-virtual-error')
  return failureCount < 1 && !final
}

/**
 * Reads through the connection. When the API says it's gone (Campus Virtual refused the token, or
 * it was disconnected elsewhere), CampusPulse's status is read again, so every screen offers to
 * connect.
 */
export async function read<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request()
  } catch (error) {
    const type = problemType(error)
    if (type === 'campus-virtual-reconnect' || type === 'campus-virtual-not-connected') {
      void queryClient.invalidateQueries({ queryKey: statusKey })
    }
    throw error
  }
}

/** Whether CampusPulse has a working Campus Virtual connection for this account. */
export function useCampusVirtualStatus({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: statusKey,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/campus-virtual', { signal })),
    enabled,
  })
}

/** Hands Moodle's token to the API, which checks it with Campus Virtual and keeps it. */
export async function connectWithToken(token: string): Promise<CampusVirtualStatus> {
  return unwrap(await api.PUT('/me/campus-virtual', { body: { token } }))
}

/** Forgets the connection on CampusPulse's server: every device and the web app lose it. */
export async function disconnectCampusVirtual(): Promise<void> {
  const result = await api.DELETE('/me/campus-virtual')
  // 404: nothing was connected; what the student asked for.
  if (!result.response.ok && result.response.status !== 404) unwrap(result)
}

const DAY = 86_400_000
/** Overdue work that is still open goes back this far (the web's; Moodle's own timeline: 14 days). */
const LOOK_BACK = 30 * DAY
/** The rest of the semester and its exams (the API takes at most a year). */
const LOOK_AHEAD = 180 * DAY

/**
 * The student's Campus Virtual timeline, soonest first: what is overdue and still open, then what
 * comes. An activity leaves it once its action is done (handed in, attempted).
 */
export function useCampusVirtualDeadlines({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: deadlinesKey,
    queryFn: ({ signal }): Promise<Deadline[]> =>
      read(async () => {
        const now = Date.now()
        const part = async (from: number, to: number) =>
          unwrap(
            await api.GET('/me/campus-virtual/deadlines', {
              params: {
                query: { from: new Date(from).toISOString(), to: new Date(to).toISOString() },
              },
              signal,
            }),
          )
        // Two reads: Campus Virtual answers at most 50 entries, oldest first, so a student with a
        // lot overdue would lose what comes next.
        const [late, ahead] = await Promise.all([
          part(now - LOOK_BACK, now),
          part(now, now + LOOK_AHEAD),
        ])
        const known = new Set(late.map((d) => d.id))
        const list = [...late, ...ahead.filter((d) => !known.has(d.id))]
        return list.map((d) => ({ ...d, dueAt: Date.parse(d.dueAt) }))
      }),
    enabled,
    staleTime: 5 * 60_000,
    retry: retryOnce,
  })
}

/** Every assignment the student can see, in every course (rules, ids). */
export function useCampusVirtualAssignments({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: assignmentsKey,
    queryFn: ({ signal }) =>
      read(async () => unwrap(await api.GET('/me/campus-virtual/assignments', { signal }))),
    enabled,
    staleTime: 5 * 60_000,
    retry: retryOnce,
  })
}

/** The list of courses: up to ten minutes old, or read again now (`fresh`; its deadlines always are). */
const coursesQuery = (fresh: boolean) => ({
  queryKey: coursesKey,
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    read(async () =>
      unwrap(await api.GET('/me/campus-virtual/courses', { params: { query: { fresh } }, signal })),
    ),
})

/** The student's Campus Virtual courses, by year and semester (their names and codes). */
export function useCampusVirtualCourses({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    ...coursesQuery(false),
    enabled,
    staleTime: 10 * 60_000,
    retry: retryOnce,
  })
}

/** Pull to refresh: a course they just enrolled in shows at once. */
export async function refreshCourses() {
  // One on its way may be answered with the older list.
  await queryClient.cancelQueries({ queryKey: coursesKey, exact: true })
  await queryClient.fetchQuery({ ...coursesQuery(true), staleTime: 0, retry: retryOnce })
}

/** One assignment: its rules, the student's submission, and what the student may do now. */
export function useAssignment(
  courseId: number | null,
  assignmentId: number | null,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: assignmentKey(courseId ?? 0, assignmentId ?? 0),
    queryFn: ({ signal }) => readAssignment(courseId ?? 0, assignmentId ?? 0, signal),
    enabled: enabled && courseId !== null && assignmentId !== null,
    staleTime: 30_000,
    retry: retryOnce,
  })
}

function readAssignment(courseId: number, assignmentId: number, signal?: AbortSignal) {
  return read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}', {
        params: { path: { courseId, assignmentId } },
        signal,
      }),
    ),
  )
}

/**
 * The assignment as Campus Virtual has it now, read again: what a confirmation is built from, so it
 * describes what is there. A save from another device can be seconds old.
 */
export function freshAssignment(courseId: number, assignmentId: number) {
  return queryClient.fetchQuery({
    queryKey: assignmentKey(courseId, assignmentId),
    queryFn: ({ signal }) => readAssignment(courseId, assignmentId, signal),
    staleTime: 0,
    // Never the copy kept on the phone, which a cold start answers from.
    persister: undefined,
  })
}

/**
 * The assignment after a write: a request of its own, always. The query cache would answer with
 * the copy kept on the phone (after a restart) or join a read that started before the write, and
 * either says the student's work isn't there. A read under way is dropped, so it can't put the
 * older state back.
 */
export async function assignmentAfterWrite(courseId: number, assignmentId: number) {
  const next = await readAssignment(courseId, assignmentId)
  await queryClient.cancelQueries({ queryKey: assignmentKey(courseId, assignmentId) })
  return next
}

/** Any activity by its course module id: its kind, dates, description and Campus Virtual link. */
export function useActivity(cmid: number | null, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: activityKey(cmid ?? 0),
    queryFn: ({ signal }) =>
      read(async () =>
        unwrap(
          await api.GET('/me/campus-virtual/activities/{cmid}', {
            params: { path: { cmid: cmid ?? 0 } },
            signal,
          }),
        ),
      ),
    enabled: enabled && cmid !== null,
    staleTime: 60_000,
    retry: retryOnce,
  })
}

/** A course's completion states (Moodle's, through the API). */
export function useCompletion(
  courseId: number | null,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: completionKey(courseId ?? 0),
    queryFn: ({ signal }) =>
      read(async () =>
        unwrap(
          await api.GET('/me/campus-virtual/courses/{courseId}/completion', {
            params: { path: { courseId: courseId ?? 0 } },
            signal,
          }),
        ),
      ),
    enabled: enabled && courseId !== null,
    staleTime: 30_000,
    retry: retryOnce,
  })
}

/**
 * Marks an activity done or not done (only where Moodle allows manual completion; the API checks
 * with a fresh read first). Answers the activity's state read again after the write; null when it
 * was changed, but couldn't be read again.
 */
export async function setCompletion(
  courseId: number,
  cmid: number,
  done: boolean,
): Promise<CvCompletion | null> {
  return afterWrite(() =>
    read(async () =>
      unwrap(
        await api.PUT('/me/campus-virtual/courses/{courseId}/completion/{cmid}', {
          params: { path: { courseId, cmid } },
          body: { done },
        }),
      ),
    ),
  )
}

/**
 * A short-lived link to one of the student's Campus Virtual files (an assignment's instructions,
 * a submitted file), for the browser: the API signs it, so it works without our token.
 */
export async function fileLink(fileId: string): Promise<string> {
  const link = await read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/files/{fileId}/link', {
        params: { path: { fileId } },
      }),
    ),
  )
  return `${apiBase}${link.url}`
}

/**
 * The file parts of a form, last and in the order its `files` declares them (the API reads them
 * so). The app's fetch (expo/fetch) sends a part from anything with `bytes()`, named and typed by
 * its `name` and `type`; React Native's own `{ uri, name, type }` parts aren't supported there.
 */
export function appendFiles(
  form: FormData,
  files: { uri: string; name: string; mimeType: string }[],
) {
  for (const file of files) {
    const part = { name: file.name, type: file.mimeType, bytes: () => new File(file.uri).bytes() }
    form.append('file', part as never)
  }
}

/**
 * Saves the submission (`PUT …/submission`, multipart): the fields as confirmed
 * (`activity/assign/request.ts`), then the new files, streamed through the API to Campus Virtual.
 */
export async function saveSubmission(
  courseId: number,
  assignmentId: number,
  fields: { [name: string]: string },
  files: { uri: string; name: string; mimeType: string }[],
): Promise<CvAssignmentDetail> {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.append(name, value)
  appendFiles(form, files)
  return read(async () =>
    unwrap(
      await api.PUT('/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}/submission', {
        params: { path: { courseId, assignmentId } },
        body: form as never,
        bodySerializer: (body: unknown) => body as FormData,
      }),
    ),
  )
}

/**
 * Submits for grading: no more changes after this (Moodle's "submit for grading"). `modifiedAt`: the
 * version the student confirmed on; another one isn't submitted.
 */
export async function submitForGrading(
  courseId: number,
  assignmentId: number,
  { acceptStatement, modifiedAt }: { acceptStatement: boolean; modifiedAt: string | null },
): Promise<CvAssignmentDetail> {
  // `confirm`: it can't be taken back, and the student confirmed it twice (required by the API soon).
  const body = { acceptStatement, modifiedAt, confirm: true }
  return read(async () =>
    unwrap(
      await api.POST(
        '/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}/submission/submit-for-grading',
        { params: { path: { courseId, assignmentId } }, body },
      ),
    ),
  )
}
