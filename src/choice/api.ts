import { useQuery } from '@tanstack/react-query'

import { api, mayHaveHappened, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { completionKey, read, retryOnce } from '@/campusVirtual/api'
import { choiceKey } from '@/quiz/api'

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

const chosenIn = (choice: Choice) => choice.options.filter((o) => o.chosen).map((o) => o.id)

/**
 * A write to the choice, which answers it read again. Without the API's own word (a dropped
 * connection, a gateway error) it may have happened all the same: the choice is read again, and
 * `done` says whether it has what was asked.
 */
async function write(cmid: number, send: () => Promise<Choice>, done: (choice: Choice) => boolean) {
  let choice: Choice
  try {
    choice = await read(send)
  } catch (error) {
    if (!mayHaveHappened(error)) throw error
    choice = await readChoice(cmid)
    queryClient.setQueryData(choiceKey(cmid), choice)
    if (!done(choice)) throw error
  }
  queryClient.setQueryData(choiceKey(cmid), choice)
  // Campus Virtual ticks it off by itself.
  void queryClient.invalidateQueries({ queryKey: completionKey(choice.courseId) })
  return choice
}

/** Answers a choice (joins a group). */
export const answerChoice = (cmid: number, optionIds: number[]) =>
  write(
    cmid,
    async () =>
      unwrap(
        await api.PUT('/me/campus-virtual/choices/{cmid}/answer', {
          params: { path: { cmid } },
          body: { optionIds },
        }),
      ),
    (choice) => {
      const chosen = chosenIn(choice)
      return chosen.length === optionIds.length && optionIds.every((id) => chosen.includes(id))
    },
  )

/** Withdraws the answer (leaves the group). */
export const withdrawChoice = (cmid: number) =>
  write(
    cmid,
    async () =>
      unwrap(
        await api.DELETE('/me/campus-virtual/choices/{cmid}/answer', {
          params: { path: { cmid } },
        }),
      ),
    (choice) => chosenIn(choice).length === 0,
  )
