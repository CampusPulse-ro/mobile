import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'

import { AnswerCard } from '@/activity/AnswerCard'
import { hasContent } from '@/activity/html'
import { Loaded } from '@/activity/Loaded'
import { useAssignmentText } from '@/activity/text'
import { Banner } from '@/components/Banner'
import { SectionTitle } from '@/components/List'
import { AnswerLines } from '@/forms/AnswerLines'
import { feedbackArrived, type Submitted } from '@/forms/arrived'
import { useKept } from '@/forms/kept'
import { HtmlContent } from '@/html/HtmlContent'

import {
  answersKey,
  asks,
  linesOf,
  thanksFor,
  useFeedback,
  type Draft,
  type FeedbackPage,
} from './api'

/**
 * A feedback (Moodle's own survey) on its activity screen: Answer, or Continue for one in
 * progress, when Campus Virtual takes answers, else why not. Submitted, it says when, and the
 * teacher's thank-you once: Campus Virtual doesn't show the answers again, not even to the student.
 */
export function FeedbackView({
  cmid,
  enabled,
  now,
}: {
  cmid: number
  enabled: boolean
  now: number
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const text = useAssignmentText()
  const query = useFeedback(cmid, { enabled })
  const kept = useKept<FeedbackPage, Draft>(answersKey(cmid))
  return (
    <Loaded query={query} enabled={enabled} label={t('feedbackActivity.loading')}>
      {(data) => {
        const thanks = data.submitted ? thanksFor(cmid) : null
        const lost = data.canAnswer ? null : kept
        return (
          <>
            {thanks && hasContent(thanks) ? (
              <HtmlContent html={thanks} courseId={data.courseId} />
            ) : null}
            <AnswerCard
              cvUrl={data.cvUrl}
              lines={[
                data.submitted &&
                  (data.submittedAt
                    ? t('feedbackActivity.submittedOn', {
                        date: text.when(Date.parse(data.submittedAt), now),
                      })
                    : t('feedbackActivity.submitted')),
                data.submitted && t('feedbackActivity.hidden'),
                !data.canAnswer &&
                  data.reason &&
                  data.reason !== 'submitted' &&
                  t(`feedbackActivity.reason.${data.reason}`),
                data.canAnswer && data.inProgress && t('questionnaire.inProgress'),
                data.canAnswer && data.submitted && data.multipleSubmit && t('questionnaire.again'),
                data.anonymous && t('feedbackActivity.anonymous'),
              ]}
              action={
                data.canAnswer
                  ? {
                      label: t(data.inProgress ? 'questionnaire.continue' : 'questionnaire.answer'),
                      icon: 'edit',
                      onPress: () =>
                        router.push({ pathname: '/feedback/[cmid]', params: { cmid } }),
                    }
                  : null
              }
            />
            {lost ? (
              <>
                <Banner tone="warning">
                  {feedbackArrived(lost.before as Submitted, data) === null
                    ? t('questionnaire.unknown')
                    : `${t('feedbackActivity.notSentClosed')} ${t('questionnaire.notSentBelow')}`}
                </Banner>
                <SectionTitle>{t('questionnaire.hadAnswered')}</SectionTitle>
                <AnswerLines
                  answers={lost.page.items.filter(asks).map((item) => ({
                    key: item.id,
                    question: [
                      item.number === null ? null : t('forms.number', { number: item.number }),
                      item.text,
                    ]
                      .filter(Boolean)
                      .join(' '),
                    lines: linesOf(item, lost.drafts[item.id]),
                  }))}
                />
              </>
            ) : null}
          </>
        )
      }}
    </Loaded>
  )
}
