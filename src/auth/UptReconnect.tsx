import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, BackHandler, Text, View } from 'react-native'

import { ApiError, isUnreachable, problemType } from '@/api/client'
import { Button, Muted } from '@/components/ui'

import {
  BackLink,
  codeSent,
  CodeStep,
  codeStyles,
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
  const [sent, setSent] = useState<CodeSent | null>(null)
  const [busy, setBusy] = useState<'reconnect' | 'new' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const messages = useCodeMessages()

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sent) setSent(null)
      else onCancel()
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

  const confirmNew = () =>
    Alert.alert(
      t('auth.upt.newTitle'),
      emailHint ? t('auth.upt.newConfirm', { email: emailHint }) : t('auth.upt.newConfirmNoHint'),
      [
        { text: t('auth.upt.cancel'), style: 'cancel', isPreferred: true },
        { text: t('auth.upt.newConfirmButton'), onPress: () => void makeNew() },
      ],
      { cancelable: true },
    )

  if (sent) {
    return (
      <CodeStep
        sent={sent}
        title={t('auth.upt.codeTitle')}
        resend={async () => (await send()) ?? sent}
        verify={(code) => finishReconnect(accessToken, code)}
        describe={describe}
        otherLabel={t('auth.back')}
        onResent={setSent}
        onBack={() => setSent(null)}
      />
    )
  }

  return (
    <View style={codeStyles.step}>
      <BackLink onPress={onCancel} />
      <Text accessibilityRole="header" style={codeStyles.heading}>
        {t('auth.upt.unlinkedTitle')}
      </Text>
      <Text style={codeStyles.about}>
        {emailHint
          ? t('auth.upt.unlinkedAbout', { email: emailHint })
          : t('auth.upt.unlinkedAboutNoHint')}
      </Text>
      {problem ? (
        <Text accessibilityLiveRegion="polite" style={codeStyles.problem}>
          {problem}
        </Text>
      ) : null}
      <Button
        label={t('auth.upt.reconnect')}
        busy={busy === 'reconnect'}
        onPress={() => {
          if (!busy) void reconnect()
        }}
      />
      <Muted>
        {emailHint
          ? t('auth.upt.reconnectAbout', { email: emailHint })
          : t('auth.upt.reconnectAboutNoHint')}
      </Muted>
      <Button
        label={t('auth.upt.makeNew')}
        variant="secondary"
        busy={busy === 'new'}
        onPress={() => {
          if (!busy) confirmNew()
        }}
      />
    </View>
  )
}
