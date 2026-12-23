import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { components } from '@/api/schema'
import { completionKey, read, retryOnce } from '@/campusVirtual/api'
import { feedbackArrived, type Submitted } from '@/forms/arrived'
import { dropAnswers, keptAnswers } from '@/forms/kept'

type Schemas = components['schemas']
export type Feedback = Schemas['CampusVirtualFeedback']
export type FeedbackPage = Schemas['CampusVirtualFeedbackPage']
export type FeedbackItem = Schemas['CampusVirtualFeedbackItem']
type Answer = Schemas['CampusVirtualFeedbackAnswer']

const root = 'campusVirtual'
export const feedbackKey = (cmid: number) => [root, 'feedback', cmid] as const

/** What it is kept under while it is being sent (`forms/kept.ts`). */
export const answersKey = (cmid: number) => `feedback-${cmid}`

export async function readFeedback(cmid: number, signal?: AbortSignal) {
  const now = await read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/feedbacks/{cmid}', { params: { path: { cmid } }, signal }),
    ),
  )
  const kept = keptAnswers(answersKey(cmid))
  if (kept && feedbackArrived(kept.before as Submitted, now)) dropAnswers(answersKey(cmid))
  return now
}

/** Moodle's own survey: whether it takes answers, one in progress, whether it was submitted. */
export function useFeedback(cmid: number, { enabled }: { enabled: boolean }) {
  return useQuery<Feedback>({
    queryKey: feedbackKey(cmid),
    enabled,
    retry: retryOnce,
    queryFn: ({ signal }) => readFeedback(cmid, signal),
  })
}

/** A page's items, with what was saved of them. */
export const readPage = (cmid: number, page: number, signal?: AbortSignal) =>
  read(async () =>
    unwrap(
      await api.GET('/me/campus-virtual/feedbacks/{cmid}/pages/{page}', {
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
  move: Schemas['CampusVirtualFeedbackMove'],
) =>
  read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/feedbacks/{cmid}/pages/{page}', {
        params: { path: { cmid, page } },
        body: { answers, move },
      }),
    ),
  )

/** The teacher's thank-you after a submission; Moodle says it once. */
const thanks = new Map<number, string>()
export const thanksFor = (cmid: number) => thanks.get(cmid) ?? null

/** Saves the last page and submits it all: this can't be undone. */
export async function submitFeedback(cmid: number, page: number, answers: Answer[]) {
  const { feedback, messageHtml } = await read(async () =>
    unwrap(
      await api.POST('/me/campus-virtual/feedbacks/{cmid}/submit', {
        params: { path: { cmid } },
        body: { page, answers, confirm: true },
      }),
    ),
  )
  thanks.set(cmid, messageHtml)
  keep(feedback)
}

/** The feedback as just read; Campus Virtual ticks it off by itself. */
export function keep(feedback: Feedback) {
  queryClient.setQueryData(feedbackKey(feedback.cmid), feedback)
  void queryClient.invalidateQueries({ queryKey: completionKey(feedback.courseId) })
}

/** One item's answer as the controls hold it. */
export interface Draft {
  value?: string
  values?: string[]
}

/** Whether the item takes an answer: a label is text, an info Campus Virtual fills in. */
export const asks = (item: FeedbackItem) => item.kind !== 'label' && item.kind !== 'info'

export function draftsOf(items: FeedbackItem[]): Record<number, Draft> {
  const drafts: Record<number, Draft> = {}
  for (const item of items)
    if (asks(item) && item.answer)
      drafts[item.id] = {
        value: item.answer.value ?? undefined,
        values: item.answer.values ?? undefined,
      }
  return drafts
}

export const isAnswered = (item: FeedbackItem, draft: Draft | undefined) =>
  !asks(item) || (draft?.values?.length ?? 0) > 0 || !!draft?.value?.trim()

/** An answer in words. */
export function linesOf(item: FeedbackItem, { value, values }: Draft = {}): string[] {
  const chosen = values ?? (value?.trim() ? [value] : [])
  return chosen.map((v) => item.options.find((o) => o.value === v)?.label ?? v)
}

/** The answers to send: nothing for an item left out. */
export const answersOf = (items: FeedbackItem[], drafts: Record<number, Draft>): Answer[] =>
  items.flatMap((item): Answer[] => {
    const draft = drafts[item.id]
    if (!asks(item) || !draft || !isAnswered(item, draft)) return []
    return item.kind === 'severalChoices'
      ? [{ itemId: item.id, values: draft.values }]
      : [{ itemId: item.id, value: draft.value }]
  })
