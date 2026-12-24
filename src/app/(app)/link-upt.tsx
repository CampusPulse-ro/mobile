import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard, StyleSheet, View } from 'react-native'

import { startLinkUpt, verifyLinkUpt } from '@/auth/account'
import {
  BackLink,
  codeSent,
  CodeStep,
  StepHeader,
  useCodeMessages,
  type CodeSent,
} from '@/auth/CodeFlow'
import { useLinkProblem } from '@/auth/useLinkProblem'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { FlowScreen } from '@/components/FlowScreen'
import { useSnackbar } from '@/components/Snackbar'
import { Steps } from '@/components/Steps'
import { space } from '@/theme'

/**
 * Linking UPT when the API wants to know that it is the student (`link-code-required`): a code to the
 * account's email, then UPT is linked. `to` is that address, masked. The unlink's screen, the other
 * way round.
 */
export default function LinkUptScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const snackbar = useSnackbar()
  const messages = useCodeMessages()
  const link = useLinkProblem()
  const to = useLocalSearchParams<{ to?: string }>().to ?? ''
  const [sent, setSent] = useState<CodeSent | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/profile'))
  const done = () => {
    // While its field is still there: Android would keep the keyboard over Profile.
    Keyboard.dismiss()
    snackbar(t('account.upt.linked'))
    leave()
  }
  const offer = async () => {
    setBusy(true)
    setProblem(null)
    try {
      const answer = await startLinkUpt()
      if (answer) setSent(codeSent(answer.emailHint, answer))
      else done()
    } catch (error) {
      setProblem(messages.sendProblem(error, link.about))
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
            title={t('account.upt.link')}
            resend={async () => {
              const answer = await startLinkUpt()
              if (answer) return codeSent(answer.emailHint, answer)
              done()
              return sent
            }}
            verify={async (code) => {
              if (await verifyLinkUpt(code)) done()
              else throw new ClosedPage()
            }}
            describe={(error) =>
              error instanceof ClosedPage ? t('account.upt.signInAgain') : link.about(error)
            }
            otherLabel={t('account.upt.cancel')}
            onResent={setSent}
            onBack={leave}
          />
        ) : (
          <View style={styles.step}>
            <BackLink onPress={leave} />
            <StepHeader
              title={t('account.upt.link')}
              about={t('account.upt.linkCode', { email: to })}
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

/** Microsoft's page had to open once more, and was closed. */
class ClosedPage extends Error {}

const styles = StyleSheet.create({ step: { gap: space.lg } })
