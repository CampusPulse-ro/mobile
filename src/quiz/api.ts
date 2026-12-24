import { useQuery } from '@tanstack/react-query'

import { ApiError, api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { read, retryOnce } from '@/campusVirtual/api'

type Schemas = components['schemas']
export type Quiz = Schemas['CampusVirtualQuiz']
export type QuizAttempt = Schemas['CampusVirtualQuizAttempt']
export type QuizReview = Schemas['CampusVirtualQuizReview']
export type ReviewQuestion = Schemas['CampusVirtualQuizReviewQuestion']
export type QuizResponse = Schemas['CampusVirtualQuizResponse']
export type QuestionState = Schemas['CampusVirtualQuestionState']
export type WatchKind = Schemas['CampusVirtualWatchKind']

/**
 * Whether an attempt is taken in the app: the API says so, and that it follows the rules for its end
 * (`attemptEnds`, CampusPulse-ro/api#146). Without them the last answers could be lost, so an older
 * API's attempts are taken on Campus Virtual.
 */
export const takenHere = (quiz: Quiz) => quiz.attemptMode === 'inApp' && quiz.attemptEnds === true

export const quizKey = (cmid: number) => ['campusVirtual', 'quiz', cmid] as const
export const choiceKey = (cmid: number) => ['campusVirtual', 'choice', cmid] as const
export const signupsKey = ['campusVirtual', 'signups'] as const

/**
 * A quiz: its window, its rules, where an attempt is taken, the attempts and grades. Read again
 * whenever the app comes back: the student may have taken it on Campus Virtual meanwhile.
 */
export function useQuiz(cmid: number, { enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: quizKey(cmid),
    enabled,
    refetchOnWindowFocus: 'always',
    retry: retryOnce,
    queryFn: ({ signal }) =>
      read(async () =>
        unwrap(
          await api.GET('/me/campus-virtual/quizzes/{cmid}', {
            params: { path: { cmid } },
            signal,
          }),
        ),
      ),
  })
}

/** A finished attempt's review, as the quiz's review options allow. */
export function useQuizReview(cmid: number, attemptId: number, { enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: [...quizKey(cmid), 'review', attemptId],
    enabled,
    staleTime: 5 * 60_000,
    retry: retryOnce,
    queryFn: ({ signal }) =>
      read(async () =>
        unwrap(
          await api.GET('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/review', {
            params: { path: { cmid, attemptId } },
            signal,
          }),
        ),
      ),
  })
}

// --- Remind me: the API's watches ---

/** The quiz or the choice says whether its opening is watched: a change is written there at once. */
function markWatched(cmid: number, kind: WatchKind, watched: boolean) {
  queryClient.setQueryData<{ watched: boolean }>(
    kind === 'quizOpens' ? quizKey(cmid) : choiceKey(cmid),
    (old) => old && { ...old, watched },
  )
}

/** The API checks it against a fresh read (409 with a reason when there's nothing to wait for). */
export async function watchOpening(cmid: number, kind: WatchKind) {
  await read(async () =>
    unwrap(await api.POST('/me/campus-virtual/watches', { body: { cmid, kind } })),
  )
  markWatched(cmid, kind, true)
}

/** 204 also when it wasn't watched. */
export async function unwatchOpening(cmid: number, kind: WatchKind) {
  await read(async () =>
    unwrap(await api.DELETE('/me/campus-virtual/watches', { params: { query: { cmid, kind } } })),
  )
  markWatched(cmid, kind, false)
}

/** Why a watch was refused: open already (or no opening time), closed, or too many watches. */
export function watchRefusalOf(error: unknown): 'open' | 'closed' | 'limit' | null {
  if (!(error instanceof ApiError) || error.type !== 'campus-virtual-watch-refused') return null
  const reason = (error.body as { reason?: string } | null)?.reason
  return reason === 'open' || reason === 'closed' || reason === 'limit' ? reason : null
}
