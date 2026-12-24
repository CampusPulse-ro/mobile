import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { AppState } from 'react-native'

import { device } from '@/device'
import { useDateTimeFormat } from '@/i18n/format'

import { EndedDialog } from './EndedDialog'
import { countsDown, endOf, useRunningQuizzes, type RunningQuiz } from './kept'
import { sendKept } from './session'

const ID = 'quiz'
export const cancelCountdown = () => device?.cancelCountdown(ID)

/**
 * A running attempt while the student is elsewhere. Outside the app a notification counts down by
 * itself ("Lab test 2, 08:41", the system's chronometer) and leads back to it; it goes when the app
 * is open again, where the live bar says it. Also goes on with the attempts the app was closed on
 * (`sendKept`), and says how one ended meanwhile.
 */
export function QuizCountdown() {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const running = useRunningQuizzes()
  useEffect(() => sendKept(), [])

  useEffect(() => {
    const tell = (active: boolean) => {
      const now = Date.now()
      const until = (quiz: RunningQuiz) => quiz.submitBy ?? quiz.endsAt ?? 0
      const first = running.find((quiz) => until(quiz) > now && countsDown(quiz, now))
      if (active || !first) cancelCountdown()
      else
        device?.showCountdown({
          id: ID,
          title: first.name,
          // With a grace period it counts down to its end: until then the student can submit it.
          text: endOf(first, now).toSubmit
            ? t('quiz.running.notificationSubmit')
            : first.submitBy !== null
              ? t('quiz.running.notificationGrace', { time: format.time(first.endsAt!) })
              : t(
                  first.overdue === 'autoAbandon'
                    ? 'quiz.running.notificationInTime'
                    : 'quiz.running.notification',
                ),
          endsAt: until(first),
          deepLink: `campuspulse://quiz/${first.cmid}/attempt`,
          channelId: 'quiz-running',
          channelName: t('quiz.running.channel'),
        })
    }
    tell(AppState.currentState === 'active')
    const subscription = AppState.addEventListener('change', (state) => tell(state === 'active'))
    return () => subscription.remove()
  }, [running, t, format])
  return <EndedDialog />
}
