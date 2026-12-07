import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler, ScrollView, StyleSheet } from 'react-native'

import { ApiError, isUnreachable, problemType } from '@/api/client'
import { meKey, sendAddEmailCode, verifyAddedEmail } from '@/auth/account'
import { codeSent, CodeStep, EmailStep, type CodeSent } from '@/auth/CodeFlow'
import { Screen } from '@/components/ui'
import { space } from '@/design/legacy'

/**
 * Profile → Account → "Add an email", for an account that has none (made with UPT, whose address
 * another account has): the address, then the code sent to it. Afterwards the student can also sign
 * in with a code to that address, and unlink UPT.
 */
export default function AddEmailScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [sent, setSent] = useState<{ sent: CodeSent; email: string } | null>(null)

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/profile'))
  // Android's Back goes one step back too: from the code to the address.
  useEffect(() => {
    if (!sent) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSent(null)
      return true
    })
    return () => subscription.remove()
  }, [sent])
  const send = async (email: string) => codeSent(email, await sendAddEmailCode(email))
  const describe = (error: unknown): string | null => {
    const kind = problemType(error)
    if (kind === 'email-in-use') return t('account.emailInUse')
    if (kind === 'email-already-verified') return t('account.emailAlreadyVerified')
    if (kind === 'email-unavailable') return t('auth.code.unavailable')
    // Not the server's answer and not the connection: the phone (not a sign-in, so its own words).
    if (!(error instanceof ApiError) && !isUnreachable(error)) return t('account.addEmailFailed')
    return null
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {sent ? (
          <CodeStep
            sent={sent.sent}
            title={t('account.addEmailCodeTitle')}
            resend={() => send(sent.email)}
            verify={async (code) => {
              queryClient.setQueryData(meKey, await verifyAddedEmail(sent.email, code))
              leave()
            }}
            describe={describe}
            otherLabel={t('auth.code.otherEmail')}
            onResent={(next) => setSent({ ...sent, sent: next })}
            onBack={() => setSent(null)}
          />
        ) : (
          <EmailStep
            title={t('account.addEmailTitle')}
            about={t('account.addEmailAbout')}
            send={send}
            describe={describe}
            onSent={(next, email) => setSent({ sent: next, email })}
            onBack={leave}
          />
        )}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.xxl },
})
