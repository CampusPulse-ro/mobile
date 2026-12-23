import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AnswerCard } from '@/activity/AnswerCard'
import { Loaded } from '@/activity/Loaded'
import { useAssignmentText } from '@/activity/text'
import { List, ListItem, SectionTitle } from '@/components/List'
import { space } from '@/theme'

import { useQuestionnaire } from './api'

/**
 * A questionnaire on its activity screen (the web's `QuestionnaireView`): Answer, or Continue for
 * one in progress, when Campus Virtual takes answers, else its own words why not; then the answers
 * the student sent, each read back.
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
  return (
    <Loaded query={query} enabled={enabled} label={t('questionnaire.loading')}>
      {(data) => (
        <>
          <AnswerCard
            cvUrl={data.cvUrl}
            lines={[
              !data.canAnswer
                ? (data.notice ?? t('questionnaire.closed'))
                : data.inProgress
                  ? t('questionnaire.inProgress')
                  : data.submissions.length > 0 && t('questionnaire.again'),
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

const styles = StyleSheet.create({ section: { gap: space.sm } })
