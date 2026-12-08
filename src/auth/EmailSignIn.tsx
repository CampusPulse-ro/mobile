import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler } from 'react-native'

import { problemType } from '@/api/client'
import { Steps } from '@/components/Steps'
import { currentLanguage } from '@/i18n'

import { codeSent, CodeStep, EmailStep, type CodeSent } from './CodeFlow'
import { movedAccount } from './refusals'
import { sendEmailCode, signInWithEmailCode } from './signIn'

/**
 * "Continue with email": the address, then the 6-digit code from the email (`CodeFlow`), on the
 * shared X axis. Back (the on-screen one or Android's) goes one step back; from the first step,
 * `onCancel`.
 */
export function EmailSignIn({ onCancel }: { onCancel: () => void }) {
  const { t } = useTranslation()
  const [sent, setSentState] = useState<{ sent: CodeSent; email: string } | null>(null)
  const [direction, setDirection] = useState<1 | -1>(1)
  const setSent = (next: { sent: CodeSent; email: string } | null) => {
    // Forward to the code, back to the address; a new code keeps the step.
    if ((next === null) !== (sent === null)) setDirection(next ? 1 : -1)
    setSentState(next)
  }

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

  const send = async (email: string) =>
    codeSent(email, await sendEmailCode(email, currentLanguage()))

  return (
    <Steps step={sent ? 'code' : 'email'} direction={direction}>
      {!sent ? (
        <EmailStep
          title={t('auth.email.title')}
          about={t('auth.email.about')}
          send={send}
          onSent={(next, email) => setSent({ sent: next, email })}
          onBack={onCancel}
        />
      ) : (
        <CodeStep
          sent={sent.sent}
          title={t('auth.code.title')}
          resend={() => send(sent.email)}
          verify={(code) => signInWithEmailCode(sent.email, code)}
          describe={(error) => {
            // The account moved its email away from this address (api #76): say where it signs in
            // now; "or Continue with UPT" only when the account has UPT linked (api #78).
            if (problemType(error) !== 'account-uses-another-email') return null
            const { emailHint, uptLinked } = movedAccount(error)
            if (emailHint) {
              return uptLinked
                ? t('auth.code.movedToUpt', { email: emailHint })
                : t('auth.code.movedTo', { email: emailHint })
            }
            return uptLinked ? t('auth.code.movedNoHintUpt') : t('auth.code.movedNoHint')
          }}
          otherLabel={t('auth.code.otherEmail')}
          onResent={(next) => setSentState({ ...sent, sent: next })}
          onBack={() => setSent(null)}
        />
      )}
    </Steps>
  )
}
