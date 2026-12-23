import { useTranslation } from 'react-i18next'

import { Loaded } from '@/activity/Loaded'
import { Banner } from '@/components/Banner'
import { SectionTitle } from '@/components/List'
import { AnswerLines } from '@/forms/AnswerLines'
import { useKept } from '@/forms/kept'

import { answersOf, type Draft } from './answers'
import { answersKey, useSentAnswers, type Question, type QuestionnairePage } from './api'
import { useAnswered } from './words'

/**
 * A questionnaire that closed before the answers were sent, or that doesn't tell whether they were:
 * what the student had answered, read back from Campus Virtual, with the page that only this phone
 * has (Campus Virtual doesn't keep the last one). For their teacher, who may still take it.
 */
export function NotSent({
  cmid,
  /** The response that wasn't sent, or may not have been, when Campus Virtual has one. */
  responseId,
  /** It wasn't sent, for sure. */
  certain,
}: {
  cmid: number
  responseId: number | null
  certain: boolean
}) {
  const { t } = useTranslation()
  const answered = useAnswered()
  const kept = useKept<QuestionnairePage, Draft>(answersKey(cmid))
  const saved = useSentAnswers(cmid, responseId ?? 0, { enabled: responseId !== null })
  const mine = kept ? withAnswers(kept.page.questions, kept.drafts) : []
  const list = (questions: Question[]) => (
    <>
      <SectionTitle>{t('questionnaire.hadAnswered')}</SectionTitle>
      <AnswerLines answers={answered(questions)} />
    </>
  )
  return (
    <>
      {certain ? (
        <Banner tone="warning">
          {responseId !== null || kept
            ? `${t('questionnaire.notSentClosed')} ${t('questionnaire.notSentBelow')}`
            : t('questionnaire.notSentClosed')}
        </Banner>
      ) : null}
      {responseId !== null ? (
        <Loaded query={saved} enabled label={t('questionnaire.review.loading')}>
          {(data) => list(data.questions.map((q) => mine.find((own) => own.id === q.id) ?? q))}
        </Loaded>
      ) : mine.length > 0 ? (
        list(mine)
      ) : null}
    </>
  )
}

/** The questions with these answers instead of their own. */
function withAnswers(questions: Question[], drafts: Record<number, Draft>): Question[] {
  const answers = answersOf(questions, drafts)
  return questions.map((q) => ({
    ...q,
    answer: answers.find((answer) => answer.questionId === q.id) ?? null,
  }))
}
