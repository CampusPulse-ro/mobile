import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { AppState } from 'react-native'

import { device } from '@/device'

import { countsDown, notRunning, recallRunning, useRunningQuizzes } from './kept'
import { sendKept } from './session'

const ID = 'quiz'
/** "Time's up" stays this long before the way back goes. */
export const AFTER_END = 2 * 60_000

export const cancelCountdown = () => device?.cancelCountdown(ID)

/**
 * A running attempt while the student is elsewhere. Outside the app a notification counts down by
 * itself ("Lab test 2, 08:41", the system's chronometer) and leads back to it; it goes when the app
 * is open again, where the live bar says it. Also brings back the attempts the app was closed on,
 * and sends the answers it still holds for them.
 */
export function QuizCountdown() {
  const { t } = useTranslation()
  const running = useRunningQuizzes()
  useEffect(() => {
    let stop: (() => void) | null = null
    let gone = false
    void recallRunning().then(() => {
      if (!gone) stop = sendKept()
    })
    return () => {
      gone = true
      stop?.()
    }
  }, [])

  useEffect(() => {
    const timers = running
      .filter((quiz) => quiz.endsAt !== null)
      .map((quiz) => ({ quiz, in: quiz.endsAt! + AFTER_END - Date.now() }))
      // A timer can't be set further ahead.
      .filter((timer) => timer.in < 2_147_000_000)
      .map((timer) =>
        setTimeout(
          () => {
            // What still waits is sent once there is a connection, which says how it ended.
            if (timer.quiz.waiting === 0) notRunning(timer.quiz.cmid)
          },
          Math.max(0, timer.in),
        ),
      )
    return () => timers.forEach(clearTimeout)
  }, [running])

  useEffect(() => {
    const tell = (active: boolean) => {
      const now = Date.now()
      const first = running.find((quiz) => (quiz.endsAt ?? 0) > now && countsDown(quiz, now))
      if (active || !first) cancelCountdown()
      else
        device?.showCountdown({
          id: ID,
          title: first.name,
          text: t('quiz.running.notification'),
          endsAt: first.endsAt!,
          deepLink: `campuspulse://quiz/${first.cmid}/attempt`,
          channelId: 'quiz-running',
          channelName: t('quiz.running.channel'),
        })
    }
    tell(AppState.currentState === 'active')
    const subscription = AppState.addEventListener('change', (state) => tell(state === 'active'))
    return () => subscription.remove()
  }, [running, t])
  return null
}
