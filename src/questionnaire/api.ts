import { useQuery } from '@tanstack/react-query'

import { moodleText } from '@/activity/html'
import { api, problemType, unwrap, type ApiError } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { completionKey, read, retryOnce } from '@/campusVirtual/api'
import { questionnaireArrived, type Latest } from '@/forms/arrived'
import { dropAnswers, keptAnswers } from '@/forms/kept'

type Schemas = components['schemas']
export type Questionnaire = Schemas['CampusVirtualQuestionnaire']
export type QuestionnairePage = Schemas['CampusVirtualQuestionnairePage']
export type Question = Schemas['CampusVirtualQuestionnaireQuestion']
export type Answer = Schemas['CampusVirtualQuestionnaireAnswer']

const root = 'campusVirtual'
export const questionnaireKey = (cmid: number) => [root, 'questionnaire', cmid] as const
/** What it is kept under while it is being sent (`forms/kept.ts`). */
export const answersKey = (cmid: number) => `questionnaire-${cmid}`

export async function readQuestionnaire(cmid: number, signal?: AbortSignal) {
  const now = await read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/questionnaires/{cmid}', {
        params: { path: { cmid } },
        signal,
      }),
    ),
  )
  const kept = keptAnswers(answersKey(cmid))
  if (kept && questionnaireArrived(kept.before as Latest, now.latest ?? null))
    dropAnswers(answersKey(cmid))
  return now
}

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
export async function submitQuestionnaire(
  cmid: number,
  { page, questions }: QuestionnairePage,
  answers: Answer[],
) {
  setDiffers(cmid, null)
  try {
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
  } catch (error) {
    // Sent, but Campus Virtual shows something else for some of its questions.
    if (problemType(error) === 'campus-virtual-written') {
      const ids = (error as ApiError).body as { differs?: number[] }
      const named = questions.filter((q) => q.id !== null && ids.differs?.includes(q.id))
      if (named.length > 0)
        setDiffers(
          cmid,
          named.map((q) => ({ number: q.number, text: moodleText(q.html) })),
        )
    }
    throw error
  }
}

/** The questions that Campus Virtual shows other answers for than were sent. */
export type Differs = { number: string | null; text: string }[]
const differsKey = (cmid: number) => [root, 'questionnaire', cmid, 'differs'] as const
export const setDiffers = (cmid: number, differs: Differs | null) =>
  queryClient.setQueryData<Differs | null>(differsKey(cmid), differs)
export const differsOf = (cmid: number) =>
  queryClient.getQueryData<Differs | null>(differsKey(cmid)) ?? null
export const useDiffers = (cmid: number) =>
  useQuery<Differs | null>({
    queryKey: differsKey(cmid),
    enabled: false,
    queryFn: () => differsOf(cmid),
  }).data ?? null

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
