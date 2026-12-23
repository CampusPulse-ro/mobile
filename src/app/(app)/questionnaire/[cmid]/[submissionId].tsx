import { useLocalSearchParams, useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { htmlToText, moodleText } from '@/activity/html'
import { Loaded } from '@/activity/Loaded'
import { useAssignmentText } from '@/activity/text'
import { Text } from '@/components/Text'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { useConnected } from '@/courses/api'
import { useDayName } from '@/forms/fields'
import { currentLanguage } from '@/i18n'
import { useQuestionnaire, useSentAnswers, type Question } from '@/questionnaire/api'
import { color, radius, space, type } from '@/theme'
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
  const linesOf = useAnswerLines()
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
              {data.questions
                .filter((question) => question.kind !== 'label')
                .map((question, index) => {
                  const lines = linesOf(question)
                  return (
                    <View key={question.id ?? index} style={styles.card} accessible>
                      <Text style={[type.bodyM, styles.muted]}>
                        {[
                          question.number ? t('forms.number', { number: question.number }) : null,
                          moodleText(question.html),
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      </Text>
                      {lines.length > 0 ? (
                        lines.map((line, i) => (
                          <Text key={i} style={[type.bodyL, styles.ink]}>
                            {line}
                          </Text>
                        ))
                      ) : (
                        <Text style={[type.bodyL, styles.muted]}>
                          {t('questionnaire.review.none')}
                        </Text>
                      )}
                    </View>
                  )
                })}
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
      case 'essay':
        return [htmlToText(answer.value)]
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  card: {
    gap: space.xs,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
