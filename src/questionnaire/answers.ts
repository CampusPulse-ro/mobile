import { htmlToText } from '@/activity/html'

import type { Answer, Question } from './api'

/** One question's answer as the controls hold it. */
export interface Draft {
  /** The option chosen, or the text, number, date or slider's value. */
  value?: string
  /** The options ticked (several choices). */
  values?: string[]
  /** A rating: row id → the column's value. */
  rows?: Record<string, string>
  /** The text of an "other" option. */
  other?: string
}

/** What the page already holds: saved before, or a slider's starting value. */
export function draftsOf(questions: Question[]): Record<number, Draft> {
  const drafts: Record<number, Draft> = {}
  for (const { id, kind, answer } of questions)
    if (id !== null && answer)
      drafts[id] = {
        // An essay comes back as Moodle's paragraphs; the field holds lines.
        value:
          answer.value == null
            ? undefined
            : kind === 'essay'
              ? htmlToText(answer.value)
              : answer.value,
        values: answer.values ?? undefined,
        rows: (answer.rows as Record<string, string> | null) ?? undefined,
        other: answer.other ?? undefined,
      }
  return drafts
}

/** Whether the student answered it (a rating: a row rated, as the API counts it). */
export function isAnswered(question: Question, draft: Draft | undefined): boolean {
  switch (question.kind) {
    case 'label':
      return true
    case 'severalChoices':
      return (draft?.values?.length ?? 0) > 0
    case 'rate':
      return Object.keys(draft?.rows ?? {}).length > 0
    default:
      return !!draft?.value?.trim()
  }
}

/** The answers to send: each kind its own fields, nothing for a question left out. */
export function answersOf(questions: Question[], drafts: Record<number, Draft>): Answer[] {
  const answers: Answer[] = []
  for (const question of questions) {
    const { id: questionId, kind, options } = question
    if (questionId === null || kind === 'label') continue
    const draft = drafts[questionId]
    if (!draft || !isAnswered(question, draft)) continue
    const other = options.some(
      (o) => o.other && (o.value === draft.value || draft.values?.includes(o.value)),
    )
      ? { other: draft.other ?? '' }
      : {}
    if (kind === 'severalChoices') answers.push({ questionId, values: draft.values, ...other })
    else if (kind === 'rate') answers.push({ questionId, rows: draft.rows })
    else answers.push({ questionId, value: draft.value, ...other })
  }
  return answers
}
