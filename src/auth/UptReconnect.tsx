import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler, StyleSheet, View } from 'react-native'

import { ApiError, isUnreachable, problemType } from '@/api/client'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { Steps } from '@/components/Steps'
import { Text } from '@/components/Text'
import { color, space, type } from '@/theme'

import {
  BackLink,
  codeSent,
  CodeStep,
  StepHeader,
  useCodeMessages,
  waitMinutes,
  type CodeSent,
} from './CodeFlow'
import { finishReconnect, signInAsNewAccount, startReconnect } from './signIn'

/**
 * "Continue with UPT" for a UPT account the student unlinked from their CampusPulse account (api
 * #69, `upt-previously-linked`). It doesn't sign in to that account on its own: the student chooses
 * to reconnect it (a code goes to that account's address, `emailHint`, masked) or to make a new
 * account. `onCancel` goes back to the start, also when Microsoft's token has expired meanwhile.
 */
export function UptReconnect({
  accessToken,
  emailHint,
  onCancel,
}: {
  accessToken: string
  emailHint: string
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [sent, setSentState] = useState<CodeSent | null>(null)
  const [direction, setDirection] = useState<1 | -1>(1)
  const setSent = (next: CodeSent | null) => {
    if ((next === null) !== (sent === null)) setDirection(next ? 1 : -1)
    setSentState(next)
  }
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState<'reconnect' | 'new' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const messages = useCodeMessages()

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sent) {
        setDirection(-1)
        setSentState(null)
      } else onCancel()
      return true
    })
    return () => subscription.remove()
  }, [sent, onCancel])

  /** This flow's own errors; the shared ones come from `CodeFlow`. */
  const describe = (error: unknown): string | null => {
    const kind = problemType(error)
    if (kind === 'microsoft-token-invalid') return t('auth.upt.expired')
    if (kind === 'already-linked') return t('auth.upt.alreadyLinked')
    if (kind === 'microsoft-unavailable' || kind === 'sign-in-unavailable') {
      return t('auth.uptUnavailable')
    }
    if (kind === 'email-unavailable') return t('auth.code.unavailable')
    return null
  }

  const send = async (): Promise<CodeSent | null> => {
    const answer = await startReconnect(accessToken)
    // null: nothing to reconnect after all, so it signed in (the root layout moves on).
    return answer ? codeSent(answer.emailHint || emailHint, answer) : null
  }

  async function reconnect() {
    setBusy('reconnect')
    setProblem(null)
    try {
      const next = await send()
      if (next) setSent(next)
    } catch (error) {
      setProblem(messages.sendProblem(error, describe))
    } finally {
      setBusy(null)
    }
  }

  async function makeNew() {
    setBusy('new')
    setProblem(null)
    try {
      await signInAsNewAccount(accessToken)
      // Signed in as the new account: the root layout moves on.
    } catch (error) {
      setProblem(
        describe(error) ??
          (error instanceof ApiError && error.status === 429
            ? t('auth.code.tooManyTries', { minutes: waitMinutes(error) })
            : error instanceof ApiError && error.status === 503
              ? t('auth.uptUnavailable')
              : isUnreachable(error)
                ? t('auth.unreachable')
                : t('auth.failed')),
      )
      setBusy(null)
    }
  }

  return (
    <Steps step={sent ? 'code' : 'choose'} direction={direction}>
      {sent ? (
        <CodeStep
          sent={sent}
          title={t('auth.upt.codeTitle')}
          resend={async () => (await send()) ?? sent}
          verify={(code) => finishReconnect(accessToken, code)}
          describe={describe}
          otherLabel={t('auth.back')}
          onResent={setSentState}
          onBack={() => setSent(null)}
        />
      ) : (
        <View style={styles.step}>
          <BackLink onPress={onCancel} />
          <StepHeader
            title={t('auth.upt.unlinkedTitle')}
            about={
              emailHint
                ? t('auth.upt.unlinkedAbout', { email: emailHint })
                : t('auth.upt.unlinkedAboutNoHint')
            }
          />
          {problem ? (
            <Banner tone="error" alert>
              {problem}
            </Banner>
          ) : null}
          <View style={styles.choice}>
            <Button
              label={t('auth.upt.reconnect')}
              size="lg"
              icon="link"
              loading={busy === 'reconnect'}
              disabled={busy === 'new'}
              onPress={() => {
                if (!busy) void reconnect()
              }}
            />
            <Text style={[type.bodyS, styles.muted, styles.center]}>
              {emailHint
                ? t('auth.upt.reconnectAbout', { email: emailHint })
                : t('auth.upt.reconnectAboutNoHint')}
            </Text>
          </View>
          <Button
            label={t('auth.upt.makeNew')}
            size="lg"
            variant="tonal"
            icon="personAdd"
            loading={busy === 'new'}
            disabled={busy === 'reconnect'}
            onPress={() => {
              if (!busy) setConfirming(true)
            }}
          />
          <Dialog
            open={confirming}
            onClose={() => setConfirming(false)}
            title={t('auth.upt.newTitle')}
            icon="personAdd"
            actions={
              <>
                <Button
                  label={t('auth.upt.cancel')}
                  variant="text"
                  onPress={() => setConfirming(false)}
                />
                <Button
                  label={t('auth.upt.newConfirmButton')}
                  variant="text"
                  onPress={() => {
                    setConfirming(false)
                    void makeNew()
                  }}
                />
              </>
            }
          >
            <Text style={[type.bodyM, styles.muted]}>
              {emailHint
                ? t('auth.upt.newConfirm', { email: emailHint })
                : t('auth.upt.newConfirmNoHint')}
            </Text>
          </Dialog>
        </View>
      )}
    </Steps>
  )
}

const styles = StyleSheet.create({
  step: { gap: space.lg },
  choice: { gap: space.sm },
  muted: { color: color.onSurfaceVariant },
  center: { textAlign: 'center' },
})
