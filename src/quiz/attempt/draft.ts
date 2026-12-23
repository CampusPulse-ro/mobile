import { htmlToText } from '@/activity/html'

import type { Answer, Question } from './api'

/** What the student has put in a question, as its controls hold it. */
export interface Draft {
  choice?: string | null
  choices?: string[]
  text?: string
  unit?: string | null
  /** Matching: stem → option. Blanks: blank → its values. */
  parts?: Record<string, string[]>
  order?: string[]
}

/** The answer Campus Virtual has now. */
export function draftOf({ input }: Question): Draft {
  switch (input?.kind) {
    case 'oneChoice':
      return { choice: input.options?.find((o) => o.selected)?.value ?? null }
    case 'severalChoices':
      return { choices: (input.options ?? []).filter((o) => o.selected).map((o) => o.value) }
    case 'text':
      return { text: input.text ?? '', unit: input.unit ?? null }
    case 'essay':
      return { text: input.essay?.text ?? '' }
    case 'matching':
      return {
        parts: Object.fromEntries(
          (input.stems ?? []).map((stem) => [stem.id, stem.value ? [stem.value] : []]),
        ),
      }
    case 'ordering':
      return { order: (input.items ?? []).map((item) => item.key) }
    case 'gaps':
      return { parts: Object.fromEntries((input.gaps ?? []).map((gap) => [gap.id, gap.values])) }
    default:
      return {}
  }
}

/** What the API takes for it: always the question's whole answer, with what it was read with. */
export function answerOf(question: Question, draft: Draft): Answer {
  const { slot, sequenceCheck, savedAt } = question
  const base: Answer = { slot, sequenceCheck, savedAt }
  switch (question.input?.kind) {
    case 'oneChoice':
      return { ...base, choice: draft.choice ?? null }
    case 'severalChoices':
      return { ...base, choices: draft.choices ?? [] }
    case 'text':
      return { ...base, text: draft.text ?? '', unit: draft.unit ?? null }
    case 'essay':
      return { ...base, text: draft.text ?? '' }
    case 'matching':
    case 'gaps':
      return { ...base, parts: draft.parts ?? {} }
    case 'ordering':
      return { ...base, order: draft.order ?? null }
    default:
      return base
  }
}

/** An essay's words, whichever way the teacher has it written. */
export const essayText = (question: Question, draft: Draft) =>
  question.input?.essay?.format === 'editor' ? htmlToText(draft.text ?? '') : (draft.text ?? '')

/**
 * Whether two answers say the same: an essay by its words, since Moodle tidies its HTML, and no
 * text by the spaces around it, which Moodle drops while the student may still be typing.
 */
export function sameAnswer(question: Question, a: Draft, b: Draft): boolean {
  if (question.input?.kind === 'essay')
    return essayText(question, a).trim() === essayText(question, b).trim()
  const said = (draft: Draft) => {
    const {
      slot: _slot,
      sequenceCheck: _check,
      savedAt: _at,
      ...answer
    } = answerOf(question, draft)
    if (answer.parts)
      answer.parts = Object.fromEntries(
        Object.entries(answer.parts as Record<string, string[]>).sort(([x], [y]) =>
          x < y ? -1 : 1,
        ),
      ) as never
    if (answer.choices) answer.choices = [...answer.choices].sort()
    if (answer.text) answer.text = answer.text.trim()
    return JSON.stringify(answer)
  }
  return said(a) === said(b)
}

/** Whether it says anything (the question map's "answered"). */
export function isAnswered(question: Question, draft: Draft): boolean {
  switch (question.input?.kind) {
    case 'oneChoice':
      return !!draft.choice
    case 'severalChoices':
      return (draft.choices?.length ?? 0) > 0
    case 'text':
      return !!draft.text?.trim()
    case 'essay':
      return !!essayText(question, draft).trim() || (question.input.essay?.files.length ?? 0) > 0
    case 'matching':
    case 'gaps':
      return Object.values(draft.parts ?? {}).some((values) => values.some((v) => v !== ''))
    case 'ordering':
      // The order shown counts as the answer, as on Campus Virtual.
      return true
    default:
      return question.state !== 'notAnswered'
  }
}

/** Words, as Moodle counts them for an essay's limits. */
export const wordCount = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0)
