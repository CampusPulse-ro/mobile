/**
 * The student's own deadlines, kept by our API (`/me/deadlines`), next to Campus Virtual's
 * (`api.ts`, read through the API). Under the `['me', …]` keys: dropped on sign-out, kept offline.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import type { components } from '@/api/schema'

export type ManualDeadline = components['schemas']['DeadlineResponse']

export const manualDeadlinesKey = ['me', 'deadlines'] as const

/** Every deadline the student added, soonest first (the API sorts them by `dueAt`). */
export function useManualDeadlines() {
  return useQuery({
    queryKey: manualDeadlinesKey,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/deadlines', { signal })),
  })
}

/** What the form edits. `course` and `notes` are '' when empty; `dueAt` is an ISO instant. */
export type DeadlineInput = { title: string; course: string; dueAt: string; notes: string }

/** The API's limits (`400 invalid-deadline` beyond them). */
export const DEADLINE_LIMITS = { title: 200, course: 200, notes: 2000 } as const

function byDue(a: ManualDeadline, b: ManualDeadline) {
  return Date.parse(a.dueAt) - Date.parse(b.dueAt)
}

/** Puts the API's answer into the cached list, so every screen shows it without a reload. */
function keep(queryClient: QueryClient, saved: ManualDeadline) {
  queryClient.setQueryData<ManualDeadline[]>(manualDeadlinesKey, (list) =>
    [...(list ?? []).filter((deadline) => deadline.id !== saved.id), saved].sort(byDue),
  )
}

/** Adds a deadline (no `id`) or saves changes to one. */
export function useSaveDeadline() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: DeadlineInput }) => {
      const title = input.title.trim()
      const course = input.course.trim()
      const notes = input.notes.trim()
      if (id === undefined) {
        return unwrap(
          await api.POST('/me/deadlines', {
            body: {
              title,
              dueAt: input.dueAt,
              course: course === '' ? null : course,
              notes: notes === '' ? null : notes,
            },
          }),
        )
      }
      // In a PATCH an empty course or notes clears it (null would leave it unchanged).
      return unwrap(
        await api.PATCH('/me/deadlines/{id}', {
          params: { path: { id } },
          body: { title, dueAt: input.dueAt, course, notes },
        }),
      )
    },
    onSuccess: (saved) => keep(queryClient, saved),
  })
}

/**
 * Ticks a deadline off (or back on). The list changes at once (the row moves to Done) and goes
 * back if the API refuses; the API's answer replaces it.
 */
export function useSetDeadlineDone() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, done }: { id: string; done: boolean }) =>
      unwrap(await api.PATCH('/me/deadlines/{id}', { params: { path: { id } }, body: { done } })),
    onMutate: async ({ id, done }) => {
      await queryClient.cancelQueries({ queryKey: manualDeadlinesKey })
      const before = queryClient.getQueryData<ManualDeadline[]>(manualDeadlinesKey)
      queryClient.setQueryData<ManualDeadline[]>(manualDeadlinesKey, (list) =>
        list?.map((deadline) => (deadline.id === id ? { ...deadline, done } : deadline)),
      )
      return { before }
    },
    onError: (_error, _vars, context) => {
      if (context?.before) queryClient.setQueryData(manualDeadlinesKey, context.before)
    },
    onSuccess: (saved) => keep(queryClient, saved),
  })
}

export function useDeleteDeadline() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const result = await api.DELETE('/me/deadlines/{id}', { params: { path: { id } } })
      // Already gone (deleted on another device) is what the student wanted.
      if (result.response.status !== 404) unwrap(result)
      return id
    },
    onSuccess: (id) =>
      queryClient.setQueryData<ManualDeadline[]>(manualDeadlinesKey, (list) =>
        (list ?? []).filter((deadline) => deadline.id !== id),
      ),
  })
}
