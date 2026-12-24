/**
 * The timetable's data, one TanStack Query hook per endpoint (see CONTRIBUTING.md, "Calling the
 * API"). Everything a student owns sits under the `['me', …]` keys, so invalidating `['me']`
 * after a change (or on sign-out) refreshes all of it.
 */
import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { addDays, BLOCK_DAYS, blocksCovering } from '@/shared/timetable/dates'

import { importedAt, toPickAgain } from './loaded'

type Schemas = components['schemas']
export type ActivityKind = Schemas['ActivityKind']
export type CalendarName = Schemas['CalendarNameResponse']
export type ChoiceSubject = Schemas['ChoiceSubjectResponse']
export type DayOfWeek = Schemas['DayOfWeek']
export type OfferedSlot = Schemas['OfferedSlotResponse']
export type Occurrence = Schemas['OccurrenceResponse']
export type Programme = Schemas['ProgrammeResponse']
export type Semester = Schemas['SemesterResponse']
export type StudentSettings = Schemas['StudentSettingsResponse']
export type StudyGroup = Schemas['StudyGroupResponse']
export type SubjectToPick = Schemas['SubjectToPick']

const settingsQuery = queryOptions({
  queryKey: ['me', 'settings'],
  queryFn: async ({ signal }) => unwrap(await api.GET('/me/settings', { signal })),
})

/**
 * The student's study group (`GET /me/settings`), whether it still applies, and what the semesters
 * need. The root layout reads it to decide on setup.
 */
export const useSettings = ({ enabled = true }: { enabled?: boolean } = {}) =>
  useQuery({ ...settingsQuery, enabled })

/** The settings as the app last read them. */
export const knownSettings = () => queryClient.getQueryData(settingsQuery.queryKey)
/** The settings as they are now, for something that may be newer than the ones read. */
export const fetchSettings = () => queryClient.fetchQuery({ ...settingsQuery, staleTime: 0 })

const HOUR = 60 * 60_000

/**
 * "There is none yet" changes the moment a semester's timetable is loaded, so it's asked again every
 * time a screen needs it, also when it came from the copy on the phone; and while it is, the screen
 * doesn't know yet, rather than saying "none" (#128).
 */
function askAgainWhenNone<T>(query: UseQueryResult<T>, none: (data: T) => boolean) {
  const asking = query.isFetching && query.data !== undefined && none(query.data)
  return asking ? { ...query, data: undefined, isPending: true as const } : query
}
const noSemester = (semester: Semester | null) => semester === null
const noProgrammes = (programmes: Programme[]) => programmes.length === 0

const semesterQuery = queryOptions({
  queryKey: ['semester', 'current'],
  queryFn: async ({ signal }) => {
    const result = await api.GET('/semesters/current', { signal })
    return result.response.status === 404 ? null : unwrap(result)
  },
  staleTime: ({ state }) => (state.data ? HOUR : 0),
})

/** The current semester's calendar; `null` when no semester has been imported yet (404). */
export const useSemester = () => askAgainWhenNone(useQuery(semesterQuery), noSemester)
/** The same for a query that needs it: the copy at hand, or read now; null when it can't be. */
export const semesterNow = () => queryClient.fetchQuery(semesterQuery).catch(() => null)

/**
 * Programmes → years → study groups, to pick a group from: this semester's, or `semesterId`'s. Empty
 * when there's no semester.
 */
export function useProgrammes(semesterId?: string) {
  const query = useQuery({
    queryKey: ['timetable', 'programmes', ...(semesterId ? [semesterId] : [])],
    queryFn: async ({ signal }) => {
      const result = await api.GET('/timetable/programmes', {
        params: { query: { semesterId } },
        signal,
      })
      return result.response.status === 404 ? [] : unwrap(result)
    },
    staleTime: ({ state }) => (state.data?.length ? HOUR : 0),
  })
  return askAgainWhenNone(query, noProgrammes)
}

/** The subjects a group's students choose (`optional` / `pickSlot`), with their offered slots. */
export function useGroupChoices(groupId: string | undefined) {
  return useQuery({
    queryKey: ['timetable', 'groups', groupId, 'choices'],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/timetable/groups/{id}/choices', {
          params: { path: { id: groupId ?? '' } },
          signal,
        }),
      ),
    enabled: Boolean(groupId),
  })
}

/** The subjects this student has chosen, with the slot picked for each. */
export function useMySubjects() {
  return useQuery({
    queryKey: ['me', 'subjects'],
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/subjects', { signal })),
  })
}

/**
 * The student's classes from `from` to `to` (campus dates, both included). Asked for in 4-week
 * blocks on a fixed grid of Mondays, so every screen asking for a day in the same block shares one
 * request and one stored answer (the widget reads them too).
 */
export function useMyTimetable(from: string, to: string, { enabled = true } = {}) {
  const blocks = blocksCovering(from, to)
  const results = useQueries({
    queries: blocks.map((start) => ({
      queryKey: ['me', 'timetable', start],
      queryFn: async ({ signal }: { signal: AbortSignal }) =>
        unwrap(
          await api.GET('/me/timetable', {
            params: { query: { from: start, to: addDays(start, BLOCK_DAYS - 1) } },
            signal,
          }),
        ),
      enabled,
    })),
  })
  const loaded = results.flatMap((result) => (result.data ? [result.data] : []))
  const complete = loaded.length === results.length
  const occurrences = loaded
    .flatMap((block) => block.occurrences)
    .filter((occurrence) => occurrence.date >= from && occurrence.date <= to)
  const notes = loaded[0]?.notes ?? []
  return {
    /** Everything asked for is here (maybe from the stored copy). */
    data: complete ? { occurrences, notes } : undefined,
    /** Subjects whose picked time an import took away: missing here until a new one is picked. */
    pickTimeAgain: toPickAgain(loaded),
    importedAt: (day: string) => importedAt(loaded, day),
    isPending: results.some((result) => result.isPending),
    isError: results.some((result) => result.isError),
    isFetching: results.some((result) => result.isFetching),
    error: results.find((result) => result.error)?.error ?? null,
    /** The oldest of the blocks, so "updated at" never claims more than it has. */
    dataUpdatedAt: complete ? Math.min(...results.map((result) => result.dataUpdatedAt)) : 0,
    refetch: () => Promise.all(results.map((result) => result.refetch())),
  }
}

export type MyTimetable = ReturnType<typeof useMyTimetable>

export type SubjectPick = { subjectId: string; offeredSlotId: string | null }

/**
 * Saves the setup: the group first (subjects are checked against it), then each picked subject,
 * then drops the ones turned off, and last that the semester's subjects are answered, also with none
 * chosen: until then the app asks. Afterwards everything under `['me']` is refetched, which is what
 * tells the root layout that setup is done; also when it stopped halfway.
 */
export function useSaveSetup() {
  return useMutation({
    mutationFn: async ({
      groupId,
      picks,
      drops,
      answers,
    }: {
      /** Null: it stays. A coming semester's group is kept for that semester alone. */
      groupId: string | null
      picks: SubjectPick[]
      drops: string[]
      /** The semester whose subjects step this was; null: it was skipped. */
      answers: string | null
    }) => {
      if (groupId) unwrap(await api.PUT('/me/settings', { body: { studyGroupId: groupId } }))
      for (const { subjectId, offeredSlotId } of picks) {
        unwrap(
          await api.PUT('/me/subjects/{subjectId}', {
            params: { path: { subjectId } },
            body: { offeredSlotId },
          }),
        )
      }
      for (const subjectId of drops) {
        unwrap(await api.DELETE('/me/subjects/{subjectId}', { params: { path: { subjectId } } }))
      }
      if (answers)
        unwrap(
          await api.PUT('/me/semesters/{semesterId}/subjects-answered', {
            params: { path: { semesterId: answers } },
          }),
        )
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  })
}
