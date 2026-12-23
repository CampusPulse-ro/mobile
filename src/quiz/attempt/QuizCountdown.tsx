import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { AppState } from 'react-native'

import { device } from '@/device'

import { countsDown, recallRunning, setRunning, useRunningQuiz } from './kept'
import { sendKept } from './session'

const ID = 'quiz'
/** "Time's up" stays this long before the way back goes. */
export const AFTER_END = 2 * 60_000

export const cancelCountdown = () => device?.cancelCountdown(ID)

/**
 * A running attempt while the student is elsewhere. Outside the app a notification counts down by
 * itself ("Lab test 2, 08:41", the system's chronometer) and leads back to it; it goes when the app
 * is open again, where the live bar says it. Also brings back the attempt the app was closed on, and
 * sends the answers it still holds for it.
 */
export function QuizCountdown() {
  const { t } = useTranslation()
  const running = useRunningQuiz()
  useEffect(() => void recallRunning().then((last) => last && sendKept(last)), [])

  const endsAt = running?.endsAt ?? null
  useEffect(() => {
    if (endsAt === null) return
    const timer = setTimeout(() => setRunning(null), Math.max(0, endsAt + AFTER_END - Date.now()))
    return () => clearTimeout(timer)
  }, [endsAt])

  useEffect(() => {
    const tell = (active: boolean) => {
      const now = Date.now()
      if (active || !running?.endsAt || running.endsAt <= now || !countsDown(running, now))
        cancelCountdown()
      else
        device?.showCountdown({
          id: ID,
          title: running.name,
          text: t('quiz.running.notification'),
          endsAt: running.endsAt,
          deepLink: `campuspulse://quiz/${running.cmid}/attempt`,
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
