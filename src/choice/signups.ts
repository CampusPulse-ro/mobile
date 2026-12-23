import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { read, retryOnce } from '@/campusVirtual/api'
import { signupsKey } from '@/quiz/api'
import { useNow } from '@/timetable/classes'

import { openFor, type Signup } from './open'

/** Every course's sign-ups (choices, group choices) with the student's answers. */
export function useSignups({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery<components['schemas']['CampusVirtualSignups']>({
    queryKey: signupsKey,
    enabled,
    staleTime: 60_000,
    retry: retryOnce,
    queryFn: ({ signal }) =>
      read(async () => unwrap(await api.GET('/me/campus-virtual/signups', { signal }))),
  })
}

/** Reads them again (pulling the course page down). */
export const refreshSignups = () => queryClient.invalidateQueries({ queryKey: signupsKey })

/** The course's sign-ups that are open now and that the student hasn't answered. */
export function useOpenSignups(courseId: number, options?: { enabled?: boolean }): Signup[] {
  const now = useNow().getTime()
  return openFor(useSignups(options).data?.items ?? [], courseId, now)
}
