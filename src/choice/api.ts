import { useQuery } from '@tanstack/react-query'

import { api, ApiError, fateOf, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { completionKey, read, retryOnce } from '@/campusVirtual/api'
import { choiceKey, signupsKey } from '@/quiz/api'

type Schemas = components['schemas']
export type Choice = Schemas['CampusVirtualChoice']
export type ChoiceOption = Schemas['CampusVirtualChoiceOption']

const readChoice = (cmid: number, signal?: AbortSignal) =>
  read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/choices/{cmid}', { params: { path: { cmid } }, signal }),
    ),
  )

/**
 * A choice or a group choice (lab slots), its options and the student's answer. While it is open
 * and on the screen (`shown`) it is read again every 10 s: places go.
 */
export function useChoice(cmid: number, { enabled, shown }: { enabled: boolean; shown: boolean }) {
  return useQuery<Choice>({
    queryKey: choiceKey(cmid),
    enabled,
    retry: retryOnce,
    refetchInterval: (query) => (shown && query.state.data?.state === 'open' ? 10_000 : false),
    queryFn: ({ signal }) => readChoice(cmid, signal),
  })
}

/** Whether the student's answer is exactly these options (none: withdrawn). */
export function answerIs(choice: Choice, optionIds: number[]) {
  const chosen = choice.options.filter((o) => o.chosen).map((o) => o.id)
  return chosen.length === optionIds.length && optionIds.every((id) => chosen.includes(id))
}

/** The choice couldn't be read after a write: it may be saved, or it is (`made`). */
export class Unsure extends Error {
  constructor(readonly made: boolean) {
    super('the choice could not be read after the write')
    this.name = 'Unsure'
  }
}

/**
 * A write to the choice, which answers it read again. When it was made without that, or nobody
 * knows whether it was (`fateOf`), the choice is read again and says whether the answer is
 * `wanted`. When that gets no answer either, it throws `Unsure`.
 */
async function write(cmid: number, wanted: number[], send: () => Promise<Choice>) {
  let choice: Choice
  try {
    choice = await read(send)
  } catch (error) {
    const fate = fateOf(error)
    if (fate === 'not') throw error
    choice = await readChoice(cmid).catch(() => {
      throw new Unsure(fate === 'made')
    })
    queryClient.setQueryData(choiceKey(cmid), choice)
    if (fate !== 'made' && !answerIs(choice, wanted)) throw error
  }
  queryClient.setQueryData(choiceKey(cmid), choice)
  // Campus Virtual ticks it off by itself.
  void queryClient.invalidateQueries({ queryKey: completionKey(choice.courseId) })
  void queryClient.invalidateQueries({ queryKey: signupsKey })
  return choice
}

/**
 * After `Unsure`: reads the choice every 5 s until Campus Virtual answers, and says whether the
 * answer is `wanted`. Null when it gave up (10 minutes, or signed out).
 */
export async function lookAgain(cmid: number, wanted: number[]): Promise<boolean | null> {
  for (let i = 0; i < 120; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5000))
    try {
      const choice = await readChoice(cmid)
      queryClient.setQueryData(choiceKey(cmid), choice)
      void queryClient.invalidateQueries({ queryKey: completionKey(choice.courseId) })
      void queryClient.invalidateQueries({ queryKey: signupsKey })
      return answerIs(choice, wanted)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null
    }
  }
  return null
}

/** Answers a choice (joins a group). */
export const answerChoice = (cmid: number, optionIds: number[]) =>
  write(cmid, optionIds, async () =>
    unwrap(
      await api.PUT('/me/campus-virtual/choices/{cmid}/answer', {
        params: { path: { cmid } },
        body: { optionIds },
      }),
    ),
  )

/** Withdraws the answer (leaves the group). */
export const withdrawChoice = (cmid: number) =>
  write(cmid, [], async () =>
    unwrap(
      await api.DELETE('/me/campus-virtual/choices/{cmid}/answer', { params: { path: { cmid } } }),
    ),
  )
