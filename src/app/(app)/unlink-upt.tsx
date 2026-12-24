import { useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard, StyleSheet, View } from 'react-native'

import { problemType } from '@/api/client'
import { meKey, startUnlinkUpt, verifyUnlinkUpt } from '@/auth/account'
import {
  BackLink,
  codeSent,
  CodeStep,
  StepHeader,
  useCodeMessages,
  type CodeSent,
} from '@/auth/CodeFlow'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { FlowScreen } from '@/components/FlowScreen'
import { useSnackbar } from '@/components/Snackbar'
import { Steps } from '@/components/Steps'
import { space } from '@/theme'

/**
 * Profile → Unlink UPT, when the account's email changed a short while ago (`unlink-code-required`):
 * a code to the address it had before, then UPT is unlinked. `to` is that address, masked.
 */
export default function UnlinkUptScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const queryClient = useQueryClient()
  const snackbar = useSnackbar()
  const messages = useCodeMessages()
  const to = useLocalSearchParams<{ to?: string }>().to ?? ''
  const [sent, setSent] = useState<CodeSent | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/profile'))
  const done = () => {
    // While its field is still there: Android would keep the keyboard over Profile.
    Keyboard.dismiss()
    void queryClient.invalidateQueries({ queryKey: meKey })
    snackbar(t('account.upt.unlinked'))
    leave()
  }
  const send = async () => {
    const answer = await startUnlinkUpt()
    return codeSent(answer.emailHint, answer)
  }
  const offer = async () => {
    setBusy(true)
    setProblem(null)
    try {
      setSent(await send())
    } catch (error) {
      setProblem(messages.sendProblem(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FlowScreen>
      <Steps step={sent ? 'code' : 'offer'} direction={1}>
        {sent ? (
          <CodeStep
            sent={sent}
            title={t('account.upt.unlinkTitle')}
            resend={send}
            verify={async (code) => {
              await verifyUnlinkUpt(code)
              done()
            }}
            describe={(error) =>
              // Not needed any more, or not linked: it's how they wanted it, or will be at once.
              problemType(error) === 'unlink-code-not-needed' ? t('account.upt.unlinkFailed') : null
            }
            otherLabel={t('account.upt.cancel')}
            onResent={setSent}
            onBack={leave}
          />
        ) : (
          <View style={styles.step}>
            <BackLink onPress={leave} />
            <StepHeader
              title={t('account.upt.unlinkTitle')}
              about={t('account.upt.codeFirst', { email: to })}
            />
            {problem ? (
              <Banner tone="error" alert>
                {problem}
              </Banner>
            ) : null}
            <Button
              label={busy ? t('auth.email.sending') : t('auth.email.send')}
              size="lg"
              loading={busy}
              onPress={() => void offer()}
            />
          </View>
        )}
      </Steps>
    </FlowScreen>
  )
}

const styles = StyleSheet.create({ step: { gap: space.lg } })
