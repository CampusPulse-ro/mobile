import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Linking, StyleSheet, View } from 'react-native'

import { useAssignmentText } from '@/activity/text'
import { useOnline } from '@/api/online'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { List, ListItem, SectionTitle } from '@/components/List'
import { SecureContext } from '@/components/secure'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { HtmlContent } from '@/html/HtmlContent'
import { useRelativeDue } from '@/i18n/due'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'

import { useQuiz, watchOpening, type Quiz, type QuizAttempt } from './api'
import { keepUnsaved, useUnsaved } from './attempt/kept'
import { foundOver } from './attempt/session'
import { StartDialog } from './attempt/StartDialog'
import { UnsavedCard } from './attempt/UnsavedCard'
import { RemindSwitch, turnedOff } from './RemindSwitch'
import { num } from './text'

const DAY = 86_400_000

/**
 * A quiz on its activity screen (`mobile-d/05` §5.1, the web's `QuizView`): the facts (time limit,
 * attempts, grade, password), the rules in plain words, where and when an attempt is taken, and the
 * student's attempts with their grades and reviews. Its dates and the teacher's text are the
 * activity's own, above and below.
 */
export function QuizView({ cmid, enabled, now }: { cmid: number; enabled: boolean; now: number }) {
  const { t } = useTranslation()
  const query = useQuiz(cmid, { enabled })
  const unsaved = useUnsaved(cmid)
  const quiz = query.data
  // Read just now, and no attempt runs: there is none to lead back to.
  const over =
    quiz !== undefined &&
    !query.isFetching &&
    !query.isError &&
    !quiz.attempts.some((a) => a.state === 'inProgress' || a.state === 'overdue')
  useEffect(() => {
    if (over) void foundOver(cmid)
  }, [over, cmid])
  if (!quiz)
    return query.isError ? (
      <Banner
        tone="error"
        title={t('activity.loadFailed')}
        action={
          <Button label={t('activity.retry')} variant="text" onPress={() => void query.refetch()} />
        }
      >
        {t('activity.loadFailedAbout')}
      </Banner>
    ) : enabled ? (
      <View style={styles.view} accessible accessibilityLabel={t('quiz.loading')}>
        <Skeleton style={styles.skFacts} />
        <Skeleton style={styles.skCard} />
      </View>
    ) : null
  return (
    <View style={styles.view}>
      {query.isError ? <Banner tone="warning">{t('activity.refreshFailed')}</Banner> : null}
      <Facts quiz={quiz} />
      <Rules quiz={quiz} />
      <AttemptCard quiz={quiz} now={now} onOpened={() => void query.refetch()} />
      {unsaved ? (
        <SecureContext.Provider
          value={quiz.restrictions.secureWindow && !quiz.restrictions.openBook}
        >
          <UnsavedCard answers={unsaved.answers} onRemove={() => void keepUnsaved(cmid, null)} />
        </SecureContext.Provider>
      ) : null}
      <Attempts quiz={quiz} now={now} />
    </View>
  )
}

const used = (quiz: Quiz) => quiz.attempts.filter((a) => a.state !== 'inProgress').length
const minutesOf = (quiz: Quiz) => Math.round((quiz.rules.timeLimitSeconds ?? 0) / 60)

/** Time limit, attempts, grade, password: only what Moodle says. */
function Facts({ quiz }: { quiz: Quiz }) {
  const { t } = useTranslation()
  const { rules } = quiz
  const facts = [
    rules.timeLimitSeconds !== null
      ? [
          t('quiz.facts.timeLimit'),
          rules.timeLimitSeconds
            ? t('quiz.minutes', { count: minutesOf(quiz) })
            : t('quiz.facts.none'),
        ]
      : null,
    rules.attemptsAllowed !== null
      ? [
          t('quiz.facts.attempts'),
          rules.attemptsAllowed
            ? t('quiz.attemptsUsed', { used: used(quiz), allowed: rules.attemptsAllowed })
            : t('quiz.attemptsUnlimited', { used: used(quiz) }),
        ]
      : null,
    quiz.maxGrade !== null
      ? [t('quiz.facts.grade'), t('quiz.outOf', { max: num(quiz.maxGrade) })]
      : null,
    rules.password ? [t('quiz.facts.password'), t('quiz.facts.passwordValue')] : null,
  ].filter((fact): fact is [string, string] => fact !== null)
  if (facts.length === 0) return null
  return (
    <View style={styles.facts}>
      {facts.map(([label, value]) => (
        <View key={label} style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
          <Text style={[type.labelM, styles.muted]}>{label}</Text>
          <Text style={[type.titleM, styles.ink]}>{value}</Text>
        </View>
      ))}
    </View>
  )
}

/** The rules that apply, in plain words. */
function Rules({ quiz }: { quiz: Quiz }) {
  const { t } = useTranslation()
  const { rules } = quiz
  const minutes = minutesOf(quiz)
  const lines = [
    rules.attemptsAllowed === 1 ? t('quiz.rule.oneAttempt') : null,
    minutes ? t('quiz.rule.timed', { count: minutes }) : null,
    rules.password ? t('quiz.rule.password') : null,
    rules.sequential ? t('quiz.rule.sequential') : null,
    minutes && rules.overdue === 'autoSubmit' ? t('quiz.rule.autoSubmit') : null,
    minutes && rules.overdue === 'gracePeriod'
      ? t('quiz.rule.grace', { count: Math.max(1, Math.round((rules.graceSeconds ?? 0) / 60)) })
      : null,
    minutes && rules.overdue === 'autoAbandon' ? t('quiz.rule.autoAbandon') : null,
  ].filter((line): line is string => Boolean(line))
  if (lines.length === 0) return null
  return (
    <View style={styles.rules}>
      {lines.map((line) => (
        <View key={line} style={styles.rule}>
          <Icon name="info" size={18} color={color.onSurfaceVariant} />
          <Text style={[type.bodyM, styles.ink, styles.flex]}>{line}</Text>
        </View>
      ))}
    </View>
  )
}

/**
 * Where the attempt stands: to be taken or running here, or on Campus Virtual and why (in the
 * browser app: Moodle's own window is a pop-up, which a Custom Tab may not open), not open yet with
 * Remind me, closed, or no attempts left and why.
 */
function AttemptCard({ quiz, now, onOpened }: { quiz: Quiz; now: number; onOpened: () => void }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const relative = useRelativeDue()
  const text = useAssignmentText()
  const opens = quiz.opensAt ? Date.parse(quiz.opensAt) : null
  const closes = quiz.closesAt ? Date.parse(quiz.closesAt) : null
  const running = quiz.attempts.find((a) => a.state === 'inProgress' || a.state === 'overdue')
  const inApp = quiz.attemptMode === 'inApp'
  const router = useRouter()
  const online = useOnline()
  const [starting, setStarting] = useState(false)
  const toAttempt = () =>
    router.push({ pathname: '/quiz/[cmid]/attempt', params: { cmid: String(quiz.cmid) } })
  const later = quiz.state === 'notOpen' && opens !== null && opens > now

  // At the opening minute, read it again.
  useEffect(() => {
    if (quiz.state === 'notOpen' && opens !== null && opens <= now) onOpened()
  }, [quiz.state, opens, now, onOpened])

  // Within a day of opening the reminder is on by itself, unless the student turned it off.
  const soon = later && opens - now < DAY
  const { cmid, watched } = quiz
  useEffect(() => {
    if (!soon || watched) return
    void turnedOff(cmid).then((off) => {
      // The switch shows it off when this fails; the student can try.
      if (!off) void watchOpening(cmid, 'quizOpens').catch(() => undefined)
    })
  }, [soon, watched, cmid])

  const go = (label: string) => (
    <View style={styles.start}>
      <Button
        label={label}
        icon="openInNew"
        onPress={() => void Linking.openURL(quiz.cvUrl).catch(() => undefined)}
      />
    </View>
  )
  const say = (words: string, live = false) => (
    <Text style={[type.bodyM, live ? styles.live : styles.muted]}>{words}</Text>
  )

  let body
  if (running && inApp)
    body = (
      <>
        {say(
          running.startedAt
            ? t('quiz.inProgress', { time: format.time(Date.parse(running.startedAt)) })
            : t('quiz.inProgressNoTime'),
          true,
        )}
        <View style={styles.start}>
          <Button
            label={online ? t('quiz.continue') : t('forum.needsConnection')}
            icon="arrowForward"
            disabled={!online}
            onPress={toAttempt}
          />
        </View>
      </>
    )
  else if (running)
    body = (
      <>
        {say(
          running.startedAt
            ? t('quiz.inProgressCv', { time: format.time(Date.parse(running.startedAt)) })
            : t('quiz.inProgressCvNoTime'),
          true,
        )}
        {go(t('quiz.phone.continue'))}
      </>
    )
  else if (quiz.state === 'notOpen')
    body = (
      <>
        <Text style={[type.titleM, styles.ink]}>
          {opens ? t('quiz.opensShort', { when: relative(opens, now) }) : t('quiz.notOpen')}
        </Text>
        {opens ? say(t('quiz.opens', { date: text.when(opens, now) })) : null}
      </>
    )
  else if (quiz.state === 'closed')
    body = say(
      closes === null
        ? t('quiz.closed')
        : t(quiz.attempts.length === 0 ? 'quiz.closedNever' : 'quiz.closedOn', {
            date: text.when(closes, now),
          }),
    )
  else if (!quiz.canStart) {
    const allowed = quiz.rules.attemptsAllowed
    body = (
      <>
        {allowed && used(quiz) >= allowed ? (
          <Text style={[type.bodyL, styles.ink]}>
            {allowed === 1 ? t('quiz.usedOne') : t('quiz.usedAll', { count: allowed })}
          </Text>
        ) : null}
        {quiz.preventReasons.map((reason) => (
          <Text key={reason} style={[type.bodyM, styles.muted]}>
            {reason}
          </Text>
        ))}
      </>
    )
  } else if (inApp)
    body = (
      <>
        {quiz.restrictions.secureWindow && !quiz.restrictions.openBook
          ? say(t('quiz.secure.card'))
          : null}
        <View style={styles.start}>
          <Button
            label={online ? t('quiz.start.button') : t('forum.needsConnection')}
            icon="arrowForward"
            disabled={!online}
            onPress={() => setStarting(true)}
          />
        </View>
      </>
    )
  else
    body = (
      <>
        {say(
          quiz.reason === 'safeExamBrowser'
            ? t('quiz.cv.seb')
            : quiz.reason === 'unsupportedTypes'
              ? t('quiz.cv.unsupported', {
                  types: quiz.unsupportedTypes
                    .map((kind) =>
                      kind === 'ddimageortext' || kind === 'ddmarker'
                        ? t(`quiz.qtype.${kind}`)
                        : kind,
                    )
                    .join(', '),
                })
              : t('quiz.cv.notInAppYet'),
        )}
        {go(t('quiz.phone.start'))}
      </>
    )
  return (
    <View style={styles.card}>
      <View style={styles.cardBody}>{body}</View>
      {later ? (
        <RemindSwitch cmid={cmid} kind="quizOpens" watched={watched} onOpen={onOpened} />
      ) : null}
      <StartDialog
        quiz={quiz}
        open={starting}
        onClose={() => setStarting(false)}
        onStarted={() => {
          setStarting(false)
          toAttempt()
        }}
        onChanged={onOpened}
      />
    </View>
  )
}

/** The student's attempts: state, grade, and Review (or when it opens, or that there is none). */
function Attempts({ quiz, now }: { quiz: Quiz; now: number }) {
  const { t } = useTranslation()
  const router = useRouter()
  const text = useAssignmentText()
  const { maxGrade } = quiz
  const line = (attempt: QuizAttempt) => {
    const [at, words, bare] =
      attempt.state === 'finished'
        ? [
            attempt.finishedAt,
            'quiz.attempt.finished' as const,
            'quiz.attempt.finishedNoDate' as const,
          ]
        : [
            attempt.startedAt,
            'quiz.attempt.inProgress' as const,
            'quiz.attempt.inProgressNoDate' as const,
          ]
    if (attempt.state === 'abandoned') return t('quiz.attempt.abandoned')
    return at ? t(words, { date: text.when(Date.parse(at), now) }) : t(bare)
  }
  return (
    <View>
      <SectionTitle>{t('quiz.attempts')}</SectionTitle>
      {quiz.attempts.length === 0 ? (
        <Text style={[type.bodyM, styles.muted]}>{t('quiz.attempt.none')}</Text>
      ) : (
        <List>
          {quiz.attempts.map((attempt) => {
            const finished = attempt.state === 'finished'
            const review = finished && attempt.reviewAvailable !== false
            const title = t('quiz.attempt.title', { number: attempt.number })
            const grade =
              attempt.grade !== null && maxGrade !== null
                ? t('quiz.gradeOf', { grade: num(attempt.grade), max: num(maxGrade) })
                : null
            const why =
              finished && !review
                ? attempt.reviewOpensAt
                  ? t('quiz.review.later', {
                      date: text.when(Date.parse(attempt.reviewOpensAt), now),
                    })
                  : t('quiz.review.none')
                : null
            return (
              <ListItem
                key={attempt.id}
                three={why !== null}
                headline={title}
                supporting={[line(attempt), why].filter(Boolean).join('\n')}
                trailing={
                  grade ? <Text style={[type.titleM, styles.ink]}>{grade}</Text> : undefined
                }
                chevron={review}
                accessibilityLabel={[title, line(attempt), grade, why].filter(Boolean).join(', ')}
                accessibilityHint={review ? t('quiz.review.open') : undefined}
                onPress={
                  review
                    ? () =>
                        router.push({
                          pathname: '/quiz/[cmid]/review/[attemptId]',
                          params: { cmid: String(quiz.cmid), attemptId: String(attempt.id) },
                        })
                    : undefined
                }
              />
            )
          })}
        </List>
      )}
      {quiz.bestGrade !== null && maxGrade !== null && quiz.attempts.length > 1 ? (
        <Text style={[type.bodyM, styles.ink, styles.best]}>
          {t('quiz.best', { grade: num(quiz.bestGrade), max: num(maxGrade) })}
        </Text>
      ) : null}
      {quiz.overallFeedbackHtml ? (
        <View style={styles.feedback}>
          <HtmlContent
            html={quiz.overallFeedbackHtml}
            textStyle={type.bodyM}
            courseId={quiz.courseId}
          />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  view: { gap: space.lg },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  fact: { width: '50%', gap: 2, paddingRight: space.sm },
  rules: { gap: space.sm },
  rule: { flexDirection: 'row', gap: space.sm },
  card: {
    borderRadius: radius.lgInc,
    overflow: 'hidden',
    backgroundColor: color.surfaceContainer,
  },
  cardBody: { gap: space.sm, padding: space.lg },
  start: { flexDirection: 'row', paddingTop: space.xs },
  best: { paddingTop: space.md, paddingHorizontal: 4 },
  feedback: {
    marginTop: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainerHigh,
  },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  live: { color: color.primary },
  skFacts: { height: 120, borderRadius: radius.lgInc },
  skCard: { height: 140, borderRadius: radius.lgInc },
})
