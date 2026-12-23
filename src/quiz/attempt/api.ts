import { ApiError, api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { appendFiles, completionKey, read } from '@/campusVirtual/api'

import { quizKey, type Quiz } from '../api'

type Schemas = components['schemas']
/** A file from the phone, for an essay. */
export interface PickedFile {
  uri: string
  name: string
  mimeType: string
  size: number | null
}
export type AttemptPage = Schemas['CampusVirtualQuizAttemptPage']
export type AttemptInfo = Schemas['CampusVirtualQuizAttemptInfo']
export type Question = Schemas['CampusVirtualQuizQuestion']
export type Input = Schemas['CampusVirtualQuizInput']
export type Gap = Schemas['CampusVirtualQuizGap']
export type Answer = Schemas['CampusVirtualQuizAnswer']
export type AttemptUpdate = Schemas['CampusVirtualQuizAttemptUpdate']
export type AttemptSummary = Schemas['CampusVirtualQuizAttemptSummary']
/** `leftOut`: the questions whose answers in the request didn't get in (an older API doesn't say). */
export type Finished = Omit<Schemas['CampusVirtualQuizAttemptFinish'], 'leftOut'> & {
  leftOut?: number[]
}

/**
 * Starts an attempt, or continues the one in progress. `confirm`: the student confirmed the start of
 * a new one; the API refuses to start one without it, so continuing never uses up an attempt when
 * the last one has just ended. A wrong password is 422 `campus-virtual-quiz-password-wrong`.
 */
export const startAttempt = (cmid: number, password: string | null, confirm: boolean) =>
  read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/quizzes/{cmid}/attempts', {
        params: { path: { cmid } },
        body: { password, confirm },
      }),
    ),
  )

/**
 * A page of the attempt: any with free navigation, the current one in a sequential quiz; null: the
 * page the attempt is on. After its time has passed, reading a page ends the attempt.
 */
export const readPage = (cmid: number, attemptId: number, page: number | null) =>
  read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}', {
        params: { path: { cmid, attemptId }, query: page === null ? {} : { page } },
      }),
    ),
  )

/** Saves answers, of any page the student may see: those questions, read again. */
export const saveAnswers = (cmid: number, attemptId: number, answers: Answer[]) =>
  read(async () =>
    unwrap(
      await api.PUT('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/answers', {
        params: { path: { cmid, attemptId } },
        body: { answers },
      }),
    ),
  )

/** Sequential quizzes: hands in this page's answers and moves on, for good. */
export const moveForward = (cmid: number, attemptId: number, page: number, answers: Answer[]) =>
  read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/pages/{page}', {
        params: { path: { cmid, attemptId, page } },
        body: { answers },
      }),
    ),
  )

/** Checks one question with its answer (quizzes that tell right away). */
export const checkQuestion = (cmid: number, attemptId: number, answer: Answer) =>
  read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/check', {
        params: { path: { cmid, attemptId } },
        body: answer,
      }),
    ),
  )

/** Another try at a checked question. */
export const tryAgain = (cmid: number, attemptId: number, slot: number, sequenceCheck: number) =>
  read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/try-again', {
        params: { path: { cmid, attemptId } },
        body: { slot, sequenceCheck },
      }),
    ),
  )

export const flagQuestion = (cmid: number, attemptId: number, slot: number, flagged: boolean) =>
  read(async () =>
    unwrap(
      await api.PUT('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/flags/{slot}', {
        params: { path: { cmid, attemptId, slot } },
        body: { flagged },
      }),
    ),
  )

/**
 * An essay's attachments become exactly `keep` (file ids) and the new `files`; its text stays.
 * `typedAt`: that text is from then at the latest, so one typed while the files travel is newer.
 */
export function saveAttachments(
  cmid: number,
  attemptId: number,
  slot: number,
  change: { sequenceCheck: number; typedAt: string; keep: string[]; files: PickedFile[] },
) {
  const form = new FormData()
  form.append('sequenceCheck', String(change.sequenceCheck))
  form.append('typedAt', change.typedAt)
  form.append('keep', JSON.stringify(change.keep))
  form.append(
    'files',
    JSON.stringify(change.files.map((f) => ({ name: f.name, bytes: f.size ?? 0 }))),
  )
  appendFiles(form, change.files)
  return read(async () =>
    unwrap(
      await api.PUT('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/attachments/{slot}', {
        params: { path: { cmid, attemptId, slot } },
        body: form as never,
        bodySerializer: (body: unknown) => body as FormData,
      }),
    ),
  )
}

/** Before handing in: every question's state, how many are left out or flagged. */
export const readSummary = (cmid: number, attemptId: number) =>
  read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/summary', {
        params: { path: { cmid, attemptId } },
      }),
    ),
  )

/**
 * Hands the attempt in (`confirm`), or ends it as the quiz says when its time ran out (`timeUp`):
 * then the last answers go before anything reads the attempt, which would end it without them. Both
 * together: handed in by the student in the last seconds. `leftOut` in the answer: the questions
 * whose answers here didn't get in. `filesKept`: essays whose files the API has, to go in with it.
 * Asked again after a lost answer, it says how it ended.
 */
export async function finishAttempt(
  cmid: number,
  attemptId: number,
  body: { confirm: boolean; timeUp: boolean; answers: Answer[]; filesKept?: number[] },
): Promise<Finished> {
  const finished = await read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/finish', {
        params: { path: { cmid, attemptId } },
        body,
      }),
    ),
  )
  keepQuiz(finished.quiz)
  return finished
}

export const readQuiz = (cmid: number) =>
  read(async () =>
    unwrap(await api.GET('/me/campus-virtual/quizzes/{cmid}', { params: { path: { cmid } } })),
  )

/** The quiz as just read after an attempt changed: its screen, the grades and the ticks follow. */
export function keepQuiz(quiz: Quiz) {
  queryClient.setQueryData(quizKey(quiz.cmid), quiz)
  void queryClient.invalidateQueries({ queryKey: completionKey(quiz.courseId) })
  void queryClient.invalidateQueries({ queryKey: ['campusVirtual', 'deadlines'] })
}

/** What the API says is wrong with a write to an attempt. */
export function problemOf(error: unknown) {
  const known = error instanceof ApiError ? error : null
  const body = (known?.body ?? {}) as {
    refusal?: string
    slots?: number[]
    inputProblems?: { slot?: number | null }[]
    preventReasons?: string[]
    endsAt?: string
    filesKept?: boolean
  }
  return {
    // The contract doesn't list `campus-virtual-quiz-hand-in` yet (CampusPulse-ro/api#146).
    type: (known?.type ?? null) as string | null,
    refusal: body.refusal ?? null,
    /** The questions it names. */
    slots:
      body.slots ??
      (body.inputProblems ?? []).map((p) => p.slot).filter((slot) => typeof slot === 'number'),
    preventReasons: body.preventReasons ?? [],
    /** `campus-virtual-quiz-hand-in`, `timeNotUp`: when the attempt ends. */
    endsAt: body.endsAt ?? null,
    /** `campus-virtual-quiz-hand-in` for an essay's files: the API has them. */
    filesKept: body.filesKept === true,
  }
}
