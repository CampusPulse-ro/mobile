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

/** What a waiting answer was made on: the question as it was read then. */
export interface Base {
  sequenceCheck: number
  savedAt: string | null
  /** What Campus Virtual had. */
  answer: Draft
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

export const baseOf = (question: Question): Base => ({
  sequenceCheck: question.sequenceCheck,
  savedAt: question.savedAt,
  answer: draftOf(question),
})

/**
 * What becomes of an answer that waits here when its question is read again (the web decides the
 * same way): `gone` (it can't be answered any more), `there` (Campus Virtual has it), `waits` (go on
 * from this read), `elsewhere` (somebody else's is newer: another device's, or a browser's).
 * Decided by what Campus Virtual had, not by the time alone: that moves from none to some when a
 * question is first read, with nothing saved.
 */
export function standingOf(
  question: Question,
  { draft, base, sent = [] }: { draft: Draft; base?: Base; sent?: Draft[] },
): 'gone' | 'there' | 'waits' | 'elsewhere' {
  if (!question.input || question.input.readOnly) return 'gone'
  const theirs = draftOf(question)
  if (sameAnswer(question, theirs, draft)) return 'there'
  if (base) {
    // The same answer, saved again since: changed there and back, so it's newer all the same.
    const again =
      base.savedAt !== null &&
      question.savedAt !== null &&
      Date.parse(question.savedAt) > Date.parse(base.savedAt)
    if (
      question.sequenceCheck === base.sequenceCheck &&
      sameAnswer(question, theirs, base.answer) &&
      !again
    )
      return 'waits'
  }
  if (sent.some((mine) => sameAnswer(question, theirs, mine))) return 'waits'
  if (!base && question.state === 'notAnswered') return 'waits'
  return 'elsewhere'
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

/** An answer in words, as the student would read it. */
export function saidIn({ input }: Question, draft: Draft): string {
  const plain = (html: string | undefined) => (html ? htmlToText(html).replace(/\s+/g, ' ') : '')
  const chosen = (values: string[], from: { value: string; html: string }[]) =>
    values.map((value) => plain(from.find((one) => one.value === value)?.html) || value).join(', ')
  switch (input?.kind) {
    case 'oneChoice':
      return draft.choice ? chosen([draft.choice], input.options ?? []) : ''
    case 'severalChoices':
      return chosen(draft.choices ?? [], input.options ?? [])
    case 'text':
      return [draft.text?.trim(), draft.unit].filter(Boolean).join(' ')
    case 'essay':
      return input.essay?.format === 'editor' ? htmlToText(draft.text ?? '') : (draft.text ?? '')
    case 'matching':
      return (input.stems ?? [])
        .map((stem) => {
          const values = (draft.parts?.[stem.id] ?? []).filter(Boolean)
          return values.length > 0
            ? `${plain(stem.html)}: ${chosen(values, input.options ?? [])}`
            : null
        })
        .filter(Boolean)
        .join('\n')
    case 'gaps':
      return (input.gaps ?? [])
        .map((gap, i) => {
          const values = (draft.parts?.[gap.id] ?? []).filter(Boolean)
          const from = gap.options.length > 0 ? gap.options : (input.dragChoices ?? [])
          return values.length > 0 ? `${i + 1}. ${chosen(values, from)}` : null
        })
        .filter(Boolean)
        .join('\n')
    case 'ordering':
      return (draft.order ?? [])
        .map((key, i) => `${i + 1}. ${plain(input.items?.find((item) => item.key === key)?.html)}`)
        .join('\n')
    default:
      return ''
  }
}

/** Words, as Moodle counts them for an essay's limits. */
export const wordCount = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0)
