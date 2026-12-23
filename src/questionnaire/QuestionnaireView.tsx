import type { TFunction } from 'i18next'
import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AnswerCard } from '@/activity/AnswerCard'
import { Loaded } from '@/activity/Loaded'
import { useAssignmentText } from '@/activity/text'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { List, ListItem, SectionTitle } from '@/components/List'
import { openLink } from '@/components/openLink'
import { useKept } from '@/forms/kept'
import { space } from '@/theme'

import { answersKey, setDiffers, useDiffers, useQuestionnaire, type Differs } from './api'
import { NotSent } from './NotSent'

/**
 * A questionnaire on its activity screen (the web's `QuestionnaireView`): Answer, or Continue for
 * one in progress, when Campus Virtual takes answers, else its own words why not; answers that
 * weren't sent before it closed; then the ones the student sent, each read back.
 */
export function QuestionnaireView({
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
  const query = useQuestionnaire(cmid, { enabled })
  const kept = useKept(answersKey(cmid))
  const differs = useDiffers(cmid)
  return (
    <Loaded query={query} enabled={enabled} label={t('questionnaire.loading')}>
      {(data) => (
        <>
          {differs ? (
            <Banner
              tone="warning"
              onDismiss={() => setDiffers(cmid, null)}
              dismissLabel={t('forms.close')}
              action={
                <Button
                  label={t('activity.openOnCv')}
                  icon="openInNew"
                  variant="text"
                  onPress={() => openLink(data.cvUrl)}
                />
              }
            >
              {differsText(t, differs)}
            </Banner>
          ) : null}
          <AnswerCard
            cvUrl={data.cvUrl}
            lines={[
              !data.canAnswer
                ? (data.notice ?? t('questionnaire.closed'))
                : data.inProgress
                  ? t('questionnaire.inProgress')
                  : data.submissions.length > 0 && t('questionnaire.again'),
              data.latest?.status === 'unknown' && t('questionnaire.unknown'),
            ]}
            action={
              data.canAnswer
                ? {
                    label: t(data.inProgress ? 'questionnaire.continue' : 'questionnaire.answer'),
                    icon: 'edit',
                    onPress: () =>
                      router.push({ pathname: '/questionnaire/[cmid]', params: { cmid } }),
                  }
                : null
            }
          />
          {!data.canAnswer && ((data.latest && data.latest.status !== 'sent') || kept) ? (
            <NotSent
              cmid={cmid}
              responseId={data.latest && data.latest.status !== 'sent' ? data.latest.id : null}
              certain={data.latest?.status !== 'unknown'}
            />
          ) : null}
          {data.submissions.length > 0 ? (
            <View style={styles.section}>
              <SectionTitle>{t('questionnaire.yourAnswers')}</SectionTitle>
              <List>
                {data.submissions.map((sent) => (
                  <ListItem
                    key={sent.id}
                    icon="checkCircle"
                    headline={t('questionnaire.sentOn', {
                      date: sent.submittedAt
                        ? text.when(Date.parse(sent.submittedAt), now)
                        : sent.submitted,
                    })}
                    chevron
                    onPress={() =>
                      router.push({
                        pathname: '/questionnaire/[cmid]/[submissionId]',
                        params: { cmid, submissionId: sent.id },
                      })
                    }
                  />
                ))}
              </List>
            </View>
          ) : null}
        </>
      )}
    </Loaded>
  )
}

/** By number when every one of them has one, else by the question itself. */
function differsText(t: TFunction, differs: Differs) {
  const numbers = differs.flatMap(({ number }) => (number ? [number.replace(/\D+$/, '')] : []))
  if (numbers.length < differs.length)
    return t('questionnaire.differs.texts', {
      list: differs.map(({ text }) => t('questionnaire.differs.quoted', { text })).join(', '),
    })
  if (numbers.length === 1) return t('questionnaire.differs.one', { number: numbers[0] })
  return t('questionnaire.differs.several', {
    list: t('questionnaire.differs.and', {
      first: numbers.slice(0, -1).join(', '),
      last: numbers.at(-1),
    }),
  })
}

const styles = StyleSheet.create({ section: { gap: space.sm } })
