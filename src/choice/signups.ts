import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { read, retryOnce } from '@/campusVirtual/api'
import { copyThenNow } from '@/campusVirtual/keptCopy'
import { signupsKey } from '@/quiz/api'
import { useNow } from '@/timetable/classes'

import { openFor, type Signup } from './open'

type Signups = components['schemas']['CampusVirtualSignups']

const readSignups = (fresh: boolean, signal: AbortSignal): Promise<Signups> =>
  read(async () =>
    unwrap(await api.GET('/me/campus-virtual/signups', { params: { query: { fresh } }, signal })),
  )

/**
 * Every course's sign-ups (choices, group choices) with the student's answers: what the API last
 * read at once, and Campus Virtual's now when that is a while ago.
 */
export function useSignups({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery<Signups>({
    queryKey: signupsKey,
    enabled,
    staleTime: 60_000,
    retry: retryOnce,
    queryFn: ({ signal }) =>
      copyThenNow(
        (fresh) => readSignups(fresh, signal),
        (copy) => queryClient.setQueryData(signupsKey, copy),
      ),
  })
}

/** Reads them on Campus Virtual now (pulling the course page down). */
export async function refreshSignups() {
  // One on its way may be answered with the older copy.
  await queryClient.cancelQueries({ queryKey: signupsKey })
  await queryClient.fetchQuery({
    queryKey: signupsKey,
    queryFn: ({ signal }) => readSignups(true, signal),
    staleTime: 0,
    retry: retryOnce,
  })
}

/** The course's sign-ups that are open now and that the student hasn't answered. */
export function useOpenSignups(courseId: number, options?: { enabled?: boolean }): Signup[] {
  const now = useNow().getTime()
  return openFor(useSignups(options).data?.items ?? [], courseId, now)
}
