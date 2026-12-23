import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { completionKey, read, retryOnce } from '@/campusVirtual/api'

type Schemas = components['schemas']
export type Questionnaire = Schemas['CampusVirtualQuestionnaire']
export type QuestionnairePage = Schemas['CampusVirtualQuestionnairePage']
export type Question = Schemas['CampusVirtualQuestionnaireQuestion']
export type Answer = Schemas['CampusVirtualQuestionnaireAnswer']

const root = 'campusVirtual'
export const questionnaireKey = (cmid: number) => [root, 'questionnaire', cmid] as const

export const readQuestionnaire = (cmid: number, signal?: AbortSignal) =>
  read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/questionnaires/{cmid}', {
        params: { path: { cmid } },
        signal,
      }),
    ),
  )

/** Whether it takes answers (Moodle's notice when not), one in progress, and the sent ones. */
export function useQuestionnaire(cmid: number, { enabled }: { enabled: boolean }) {
  return useQuery<Questionnaire>({
    queryKey: questionnaireKey(cmid),
    enabled,
    retry: retryOnce,
    queryFn: ({ signal }) => readQuestionnaire(cmid, signal),
  })
}

/** A page's questions, with what was saved of them. */
export const readPage = (cmid: number, page: number, signal?: AbortSignal) =>
  read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/questionnaires/{cmid}/pages/{page}', {
        params: { path: { cmid, page } },
        signal,
      }),
    ),
  )

/** Saves a page (its answers become exactly these) and moves: the page moved to. */
export const savePage = (
  cmid: number,
  page: number,
  answers: Answer[],
  move: Schemas['CampusVirtualQuestionnaireMove'],
) =>
  read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/questionnaires/{cmid}/pages/{page}', {
        params: { path: { cmid, page } },
        body: { answers, move },
      }),
    ),
  )

/** Saves the last page and sends the answers: this can't be undone. */
export async function submitQuestionnaire(cmid: number, page: number, answers: Answer[]) {
  keep(
    await read(async () =>
      unwrap(
        await api.POST('/me/campus-virtual/questionnaires/{cmid}/submit', {
          params: { path: { cmid } },
          body: { page, answers, confirm: true },
        }),
      ),
    ),
  )
}

/** The questionnaire as just read; Campus Virtual ticks it off by itself. */
export function keep(questionnaire: Questionnaire) {
  queryClient.setQueryData(questionnaireKey(questionnaire.cmid), questionnaire)
  void queryClient.invalidateQueries({ queryKey: completionKey(questionnaire.courseId) })
}

/** Answers that were sent, read back. */
export function useSentAnswers(
  cmid: number,
  submissionId: number,
  { enabled }: { enabled: boolean },
) {
  return useQuery({
    queryKey: [root, 'questionnaire', cmid, 'sent', submissionId],
    enabled,
    retry: retryOnce,
    staleTime: Infinity,
    queryFn: ({ signal }) =>
      read(async () =>
        unwrap(
          await api.GET('/me/campus-virtual/questionnaires/{cmid}/submissions/{submissionId}', {
            params: { path: { cmid, submissionId } },
            signal,
          }),
        ),
      ),
  })
}
