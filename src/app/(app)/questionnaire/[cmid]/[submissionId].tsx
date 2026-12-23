import { useLocalSearchParams, useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Loaded } from '@/activity/Loaded'
import { useAssignmentText } from '@/activity/text'
import { Text } from '@/components/Text'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { useConnected } from '@/courses/api'
import { AnswerLines } from '@/forms/AnswerLines'
import { useQuestionnaire, useSentAnswers } from '@/questionnaire/api'
import { useAnswered } from '@/questionnaire/words'
import { color, space, type } from '@/theme'
import { useNow } from '@/timetable/classes'

/** Answers the student sent (`/questionnaire/<cmid>/<submissionId>`): each question, in words. */
export default function SentAnswersScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const bar = useAppBarScroll()
  const text = useAssignmentText()
  const now = useNow().getTime()
  const params = useLocalSearchParams<{ cmid: string; submissionId: string }>()
  const cmid = Number(params.cmid)
  const { connected } = useConnected()
  const name = useQuestionnaire(cmid, { enabled: false }).data?.name
  const answers = useSentAnswers(cmid, Number(params.submissionId), { enabled: connected })
  const answered = useAnswered()
  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        onScroll={bar.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          gap: space.lg,
          paddingHorizontal: space.lg,
          paddingTop: insets.top + BAR + space.sm,
          paddingBottom: insets.bottom + space.xxl,
        }}
      >
        <Loaded query={answers} enabled label={t('questionnaire.review.loading')}>
          {(data) => (
            <>
              <Text style={[type.titleL, styles.ink]} accessibilityRole="header">
                {t('questionnaire.sentOn', {
                  date: data.submittedAt
                    ? text.when(Date.parse(data.submittedAt), now)
                    : data.submitted,
                })}
              </Text>
              <AnswerLines answers={answered(data.questions)} />
            </>
          )}
        </Loaded>
      </Animated.ScrollView>
      <TopAppBar
        title={name ?? t('questionnaire.yourAnswers')}
        scrollY={bar.scrollY}
        onBack={() => router.back()}
        backLabel={t('nav.back')}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  ink: { color: color.onSurface },
})
