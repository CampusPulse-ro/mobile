import { useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { FileRow } from '@/activity/FileRow'
import { useAssignmentText } from '@/activity/text'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { List } from '@/components/List'
import { SavedNotice } from '@/components/SavedNotice'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { Waiting } from '@/components/Waiting'
import { useConnected } from '@/courses/api'
import { HtmlContent } from '@/html/HtmlContent'
import { useQuiz, useQuizReview, type ReviewQuestion } from '@/quiz/api'
import { Response } from '@/quiz/Response'
import { num, STATE_LOOK, useDuration } from '@/quiz/text'
import { color, radius, space, type } from '@/theme'
import { useNow } from '@/timetable/classes'

/**
 * A finished attempt's review (`/quiz/<cmid>/review/<attemptId>`, `mobile-d/05` §5.1): when it
 * finished and how long it took, the grade, the question map, then each question as the student
 * answered it, with Moodle's marks, feedback and right answers where the quiz shows them.
 */
export default function QuizReviewScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const bar = useAppBarScroll()
  const now = useNow().getTime()
  const params = useLocalSearchParams<{ cmid: string; attemptId: string }>()
  const cmid = Number(params.cmid)
  const { connected } = useConnected()
  const quiz = useQuiz(cmid, { enabled: connected && cmid > 0 }).data
  const review = useQuizReview(cmid, Number(params.attemptId), { enabled: connected && cmid > 0 })
  const text = useAssignmentText()
  const duration = useDuration()
  const scroll = useRef<Animated.ScrollView>(null)
  const places = useRef(new Map<number, number>())
  const listY = useRef(0)
  const [refreshing, setRefreshing] = useState(false)
  const data = review.data

  const refresh = async () => {
    setRefreshing(true)
    await review.refetch().catch(() => undefined)
    setRefreshing(false)
  }
  const jump = (slot: number) => {
    const y = places.current.get(slot)
    if (y !== undefined)
      scroll.current?.scrollTo({
        y: listY.current + y - insets.top - BAR - space.sm,
        animated: true,
      })
  }

  let body
  if (!data)
    body = review.isError ? (
      <Banner
        tone="error"
        title={t('activity.loadFailed')}
        action={
          <Button
            label={t('activity.retry')}
            variant="text"
            onPress={() => void review.refetch()}
          />
        }
      >
        {t('activity.loadFailedAbout')}
      </Banner>
    ) : (
      <Waiting label={t('quiz.review.loading')} style={styles.content}>
        <Skeleton style={styles.skHead} />
        <Skeleton style={styles.skQuestion} />
        <Skeleton style={styles.skQuestion} />
      </Waiting>
    )
  else {
    const started = data.startedAt ? Date.parse(data.startedAt) : null
    const finished = data.finishedAt ? Date.parse(data.finishedAt) : null
    const graded = data.questions.filter((q) => q.type !== 'description')
    body = (
      <>
        <SavedNotice query={review} />
        <View style={styles.head}>
          <Text style={[type.headlineS, styles.ink]} accessibilityRole="header">
            {t('quiz.review.title', { number: data.number })}
          </Text>
          {finished ? (
            <Text style={[type.bodyM, styles.muted]}>
              {started
                ? t('quiz.review.finishedTook', {
                    when: text.when(finished, now),
                    took: duration(finished - started),
                  })
                : t('quiz.review.finished', { when: text.when(finished, now) })}
            </Text>
          ) : null}
          {data.grade !== null && data.maxGrade !== null ? (
            <Text style={[type.titleL, styles.ink]}>
              {t('quiz.gradeOf', { grade: num(data.grade), max: num(data.maxGrade) })}
            </Text>
          ) : null}
        </View>
        {graded.length > 1 ? (
          <View style={styles.map} accessibilityLabel={t('quiz.map')}>
            {graded.map((question) => {
              const look = STATE_LOOK[question.state]
              return (
                <Pressable
                  key={question.slot}
                  accessibilityRole="button"
                  accessibilityLabel={t('quiz.mapItem', {
                    number: question.number,
                    state: t(`quiz.state.${question.state}`),
                  })}
                  onPress={() => jump(question.slot)}
                  style={({ pressed }) => [styles.mapItem, pressed && styles.pressed]}
                >
                  <Text style={[type.labelL, styles.ink]}>{question.number}</Text>
                  <Icon name={look.icon} size={16} color={look.tint} />
                </Pressable>
              )
            })}
          </View>
        ) : null}
        <View
          style={styles.questions}
          onLayout={(e) => {
            listY.current = e.nativeEvent.layout.y
          }}
        >
          {data.questions.map((question) => (
            <View
              key={question.slot}
              onLayout={(e) => places.current.set(question.slot, e.nativeEvent.layout.y)}
            >
              <Question question={question} courseId={quiz?.courseId ?? null} />
            </View>
          ))}
        </View>
      </>
    )
  }

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        ref={scroll}
        onScroll={bar.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + BAR + space.sm, paddingBottom: insets.bottom + space.xxl },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            progressViewOffset={insets.top + BAR}
            colors={[color.primary]}
            progressBackgroundColor={color.surfaceContainerHigh}
          />
        }
      >
        {body}
      </Animated.ScrollView>
      <TopAppBar
        title={quiz?.name ?? t('quiz.review.open')}
        scrollY={bar.scrollY}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        backLabel={t('nav.back')}
      />
    </View>
  )
}

/** Types answered inside their own text: the response is that text with the answers in it. */
const IN_THE_TEXT = new Set(['ddwtos', 'gapselect', 'multianswer'])

function Question({ question, courseId }: { question: ReviewQuestion; courseId: number | null }) {
  const { t } = useTranslation()
  if (question.type === 'description')
    return <HtmlContent html={question.questionHtml} lines={null} courseId={courseId} />
  const look = STATE_LOOK[question.state]
  return (
    <View style={styles.question}>
      <View style={styles.title}>
        <Text style={[type.titleM, styles.ink]} accessibilityRole="header">
          {t('quiz.question', { number: question.number })}
        </Text>
        <View style={styles.state}>
          <Icon name={look.icon} size={18} color={look.tint} />
          <Text style={[type.labelL, { color: look.tint }]}>
            {t(`quiz.state.${question.state}`)}
          </Text>
        </View>
        <Text style={[type.labelL, styles.muted, styles.mark]}>
          {question.mark !== null
            ? t('quiz.markOf', { mark: num(question.mark), max: num(question.maxMark) })
            : t('quiz.marks', { count: question.maxMark, value: num(question.maxMark) })}
        </Text>
      </View>
      {IN_THE_TEXT.has(question.type) ? null : (
        <HtmlContent html={question.questionHtml} lines={null} courseId={courseId} />
      )}
      <Response response={question.response} courseId={courseId} />
      {question.files.length > 0 ? (
        <List>
          {question.files.map((file) => (
            <FileRow
              key={file.fileId}
              name={file.name}
              bytes={file.size}
              fileId={file.fileId}
              mimeType={file.mimeType}
              modifiedAt={file.modifiedAt}
              courseId={courseId}
            />
          ))}
        </List>
      ) : null}
      {question.feedbackHtml ? (
        <View style={styles.feedback}>
          <HtmlContent
            html={question.feedbackHtml}
            lines={null}
            textStyle={type.bodyM}
            courseId={courseId}
          />
        </View>
      ) : null}
      {question.rightAnswerHtml ? (
        <HtmlContent
          html={question.rightAnswerHtml}
          lines={null}
          textStyle={type.bodyM}
          courseId={courseId}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: space.lg, gap: space.lg },
  head: { gap: 4, paddingHorizontal: 4 },
  map: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  mapItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
    backgroundColor: color.surfaceContainerHigh,
  },
  pressed: { opacity: 0.8 },
  questions: { gap: space.lg },
  question: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  title: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.md },
  state: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  mark: { flexGrow: 1, textAlign: 'right' },
  feedback: {
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceContainerHigh,
  },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  skHead: { height: 72, borderRadius: radius.lg },
  skQuestion: { height: 200, borderRadius: radius.lgInc },
})
