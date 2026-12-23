import { useTranslation } from 'react-i18next'

import { moodleText } from '@/activity/html'
import type { Answered } from '@/forms/AnswerLines'
import { useDayName } from '@/forms/fields'
import { currentLanguage } from '@/i18n'

import type { Question } from './api'

/** Each question with its answer in words; labels left out. */
export function useAnswered() {
  const { t } = useTranslation()
  const linesOf = useAnswerLines()
  return (questions: Question[]): Answered[] =>
    questions
      .filter((question) => question.kind !== 'label')
      .map((question, index) => ({
        key: question.id ?? -1 - index,
        question: [
          question.number ? t('forms.number', { number: question.number }) : null,
          moodleText(question.html),
        ]
          .filter(Boolean)
          .join(' '),
        lines: linesOf(question),
      }))
}

/** An answer in words: the options chosen (with an "other"'s text), each row's column, a date and
 * a number as the app's language writes them. */
function useAnswerLines() {
  const dayName = useDayName()
  const number = (value: string) => {
    const n = Number(value.replace(',', '.'))
    return Number.isFinite(n)
      ? n.toLocaleString(currentLanguage(), { maximumFractionDigits: 6 })
      : value
  }
  return (question: Question): string[] => {
    const { answer } = question
    if (!answer) return []
    const option = (value: string) => {
      const found = question.options.find((o) => o.value === value)
      const text = found ? moodleText(found.html) : value
      return found?.other && answer.other ? `${text} ${answer.other}` : text
    }
    const rows = (answer.rows ?? {}) as Record<string, string>
    switch (question.kind) {
      case 'severalChoices':
        return (answer.values ?? []).map(option)
      case 'rate':
        return question.rows
          .filter((row) => rows[row.id] !== undefined)
          .map((row) => {
            const column = question.columns.find((c) => c.value === rows[row.id])
            const name =
              moodleText(row.html) || [row.leftLabel, row.rightLabel].filter(Boolean).join(' – ')
            return `${name}: ${column?.label ?? rows[row.id]}`
          })
      default:
    }
    if (!answer.value) return []
    switch (question.kind) {
      case 'yesNo':
      case 'oneChoice':
      case 'dropdown':
        return [option(answer.value)]
      case 'date':
        return [dayName(answer.value)]
      case 'number':
      case 'slider':
        return [number(answer.value)]
      default:
        return [answer.value]
    }
  }
}
