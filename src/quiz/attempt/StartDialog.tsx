import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { moodleText } from '@/activity/html'
import { fateOf } from '@/api/client'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { haptic } from '@/design/haptics'
import { color, space, type } from '@/theme'

import type { Quiz } from '../api'
import { problemOf, startAttempt } from './api'
import { openSession } from './session'
import { steady } from './time'

/**
 * Starting an attempt, asked twice because it counts as soon as it starts: the timer, the attempts
 * left, what the secure window turns off, the password when there is one; then the plain question.
 */
export function StartDialog({
  quiz,
  open,
  onClose,
  onStarted,
  onChanged,
}: {
  quiz: Quiz
  open: boolean
  onClose: () => void
  onStarted: () => void
  /** The quiz isn't as it was shown: read it again. */
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const [step, setStep] = useState<1 | 2>(1)
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<{ password: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const { rules, restrictions } = quiz
  const used = quiz.attempts.filter((a) => a.state !== 'inProgress').length
  const allowed = rules.attemptsAllowed ?? 0
  const left = allowed > 0 ? allowed - used : null
  const only = left === 1 && allowed === 1
  const minutes = Math.round((rules.timeLimitSeconds ?? 0) / 60)

  const close = () => {
    setStep(1)
    setPassword('')
    setProblem(null)
    onClose()
  }
  const start = async () => {
    setBusy(true)
    setProblem(null)
    try {
      const askedAt = steady()
      const { page } = await startAttempt(quiz.cmid, rules.password ? password : null, true)
      if (!(await openSession(quiz, page, askedAt))) return
      haptic('success')
      setStep(1)
      setPassword('')
      onStarted()
    } catch (error) {
      haptic('reject')
      setStep(1)
      const { type: kind, preventReasons } = problemOf(error)
      if (kind === 'campus-virtual-quiz-password-wrong')
        setProblem({ password: true, text: t('quiz.password.wrong') })
      else {
        // Without an answer it may have started: the quiz, read again, says so and offers to go on.
        onChanged()
        if (fateOf(error) !== 'not') setProblem({ password: false, text: t('quiz.startUnsure') })
        else
          setProblem({
            password: false,
            text: preventReasons.length
              ? preventReasons.map(moodleText).join(' ')
              : t('quiz.startFailed'),
          })
      }
    }
    setBusy(false)
  }

  const lines = [
    minutes > 0 ? t('quiz.start.timer', { count: minutes }) : null,
    // Android stops the app's clock behind another one: nothing hands it in then.
    rules.overdue === 'autoAbandon' ? t('quiz.start.stay') : null,
    // Nothing hands it in at the end of its grace period, here or on Campus Virtual.
    rules.overdue === 'gracePeriod'
      ? t('quiz.start.staySubmit', {
          count: Math.max(1, Math.round((rules.graceSeconds ?? 0) / 60)),
        })
      : null,
    left === null
      ? null
      : left === 1
        ? t(only ? 'quiz.start.only' : 'quiz.start.last')
        : t('quiz.start.left', { count: left }),
    restrictions.secureWindow && !restrictions.openBook ? t('quiz.start.secure') : null,
  ].filter((line) => line !== null)
  return (
    <Dialog
      open={open}
      onClose={close}
      busy={busy}
      icon={step === 1 ? 'quiz' : 'warning'}
      title={
        step === 1
          ? t('quiz.start.title')
          : left === 1
            ? t(only ? 'quiz.start.onlyTitle' : 'quiz.start.lastTitle')
            : t('quiz.start.confirmTitle', { number: used + 1 })
      }
      actions={
        <>
          <Button label={t('quiz.start.cancel')} variant="text" disabled={busy} onPress={close} />
          <Button
            label={t(step === 1 ? 'quiz.start.next' : 'quiz.start.go')}
            variant="text"
            loading={busy}
            disabled={rules.password && !password}
            onPress={() => {
              if (step === 1) setStep(2)
              else void start()
            }}
          />
        </>
      }
    >
      <View style={styles.body}>
        {step === 2 ? (
          <Text style={[type.bodyM, styles.muted]}>
            {left === 1
              ? t(only ? 'quiz.start.onlyConfirm' : 'quiz.start.lastConfirm')
              : left !== null
                ? t('quiz.start.confirmLeft', { count: left })
                : t('quiz.start.confirmCounts')}
          </Text>
        ) : (
          <>
            {lines.map((line) => (
              <Text key={line} style={[type.bodyM, styles.ink]}>
                {line}
              </Text>
            ))}
            <Text style={[type.bodyM, styles.muted]}>{t('quiz.start.lastWriter')}</Text>
            {rules.password ? (
              <TextField
                label={t('quiz.password.label')}
                secureTextEntry
                raised
                autoCapitalize="none"
                autoCorrect={false}
                value={password}
                error={problem?.password ? problem.text : null}
                onChangeText={setPassword}
              />
            ) : null}
            {problem && !problem.password ? (
              <Text style={[type.bodyM, styles.error]} accessibilityLiveRegion="polite">
                {problem.text}
              </Text>
            ) : null}
          </>
        )}
      </View>
    </Dialog>
  )
}

const styles = StyleSheet.create({
  body: { gap: space.md },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
})
