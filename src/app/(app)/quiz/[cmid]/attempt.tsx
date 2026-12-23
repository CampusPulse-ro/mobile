import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { BAR, TopAppBar } from '@/components/TopAppBar'
import { problemOf, readQuiz, startAttempt } from '@/quiz/attempt/api'
import { AttemptView } from '@/quiz/attempt/AttemptView'
import { notRunning } from '@/quiz/attempt/kept'
import { openSession, sessionOf, useSession } from '@/quiz/attempt/session'
import { color, space, type } from '@/theme'

/**
 * A quiz attempt in progress (`/quiz/<cmid>/attempt`): the one this app has open, or, after the app
 * was closed, the running one continued. It never starts a new attempt: the quiz's own screen does,
 * after asking.
 */
export default function AttemptRoute() {
  const cmid = Number(useLocalSearchParams<{ cmid: string }>().cmid)
  const session = useSession(cmid)
  // A session belongs to its own screen: another one starts it afresh.
  return session ? <AttemptView key={session.id} session={session} /> : <Resume cmid={cmid} />
}

function Resume({ cmid }: { cmid: number }) {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [step, setStep] = useState<'going' | 'password' | 'failed'>('going')
  const [password, setPassword] = useState('')
  const [wrong, setWrong] = useState(false)
  const started = useRef(false)

  const resume = async (withPassword: string | null) => {
    setStep(withPassword === null ? 'going' : 'password')
    setWrong(false)
    try {
      const quiz = await readQuiz(cmid)
      const running = quiz.attempts.some((a) => a.state === 'inProgress' || a.state === 'overdue')
      if (!running || quiz.attemptMode !== 'inApp') {
        // Over meanwhile, or taken on Campus Virtual: the quiz's screen says how it stands.
        notRunning(cmid)
        router.replace({ pathname: '/activity/[cmid]', params: { cmid: String(cmid) } })
        return
      }
      const { page } = await startAttempt(cmid, withPassword)
      if (!sessionOf(cmid)) await openSession(quiz, page)
    } catch (error) {
      const { type: problem } = problemOf(error)
      if (problem === 'campus-virtual-quiz-password-needed') setStep('password')
      else if (problem === 'campus-virtual-quiz-password-wrong') {
        setStep('password')
        setWrong(true)
      } else setStep('failed')
    }
  }
  useEffect(() => {
    if (started.current) return
    started.current = true
    void resume(null)
  })

  return (
    <View style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + BAR + space.sm }]}
      >
        {step === 'password' ? (
          <>
            <Text style={[type.bodyL, styles.ink]}>{t('quiz.password.again')}</Text>
            <TextField
              label={t('quiz.password.label')}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              value={password}
              error={wrong ? t('quiz.password.wrong') : null}
              onChangeText={setPassword}
            />
            <Button
              label={t('quiz.continue')}
              icon="arrowForward"
              disabled={!password}
              onPress={() => void resume(password)}
            />
          </>
        ) : step === 'failed' ? (
          <Banner
            tone="error"
            title={t('quiz.resumeFailed')}
            action={
              <Button
                label={t('activity.retry')}
                variant="text"
                onPress={() => void resume(password || null)}
              />
            }
          >
            {t('quiz.resumeFailedAbout')}
          </Banner>
        ) : (
          <View style={styles.content} accessible accessibilityLabel={t('quiz.resuming')}>
            <Skeleton style={styles.question} />
            <Skeleton style={styles.question} />
          </View>
        )}
      </ScrollView>
      <TopAppBar
        title={t('quiz.resuming')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        backLabel={t('nav.back')}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { gap: space.lg, paddingHorizontal: space.lg },
  question: { height: 180, borderRadius: 20 },
  ink: { color: color.onSurface },
})
