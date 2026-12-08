import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler, StyleSheet, View, type TextInput } from 'react-native'

import { ApiError, isUnreachable, problemType } from '@/api/client'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Steps } from '@/components/Steps'
import { space } from '@/theme'

import { startEmailChange, verifyEmailChange, type Me } from './account'
import { wrongCodes, type CodeField } from './refusals'
import {
  BackLink,
  CODE_DIGITS,
  CodeInput,
  codeSent,
  CodeStep,
  EmailStep,
  StepHeader,
  useCodeMessages,
  type CodeSent,
} from './CodeFlow'

type Sent = { sent: CodeSent; email: string; currentRequired: boolean }

/**
 * Replacing the account's email (api #76): the new address, then the code sent to it, and when no
 * UPT account is linked also the code sent to the current address (two fields; the wrong ones are
 * marked from `wrongCodes`). Profile's "Change email" and the optional setup step after a first
 * "Continue with UPT" both use it. `onChanged` gets the account with its new email.
 */
export function ChangeEmailFlow({
  title,
  about,
  current,
  onChanged,
  onCancel,
  aside,
}: {
  title: string
  about: string
  /** The account's email now, named in the two-code step. */
  current: string
  onChanged: (me: Me) => void
  onCancel: () => void
  /** Shown under the address step only (Profile's "Link UPT first"). */
  aside?: ReactNode
}) {
  const { t } = useTranslation()
  const [sent, setSent] = useState<Sent | null>(null)
  // The last start's whole answer: EmailStep reports only where the code went.
  const pending = useRef<Sent | null>(null)

  // Android's Back goes from a code step back to the address, as on the other code flows.
  useEffect(() => {
    if (!sent) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSent(null)
      return true
    })
    return () => subscription.remove()
  }, [sent])

  const describe = (error: unknown): string | null => {
    const kind = problemType(error)
    if (kind === 'email-in-use') return t('account.emailInUse')
    if (kind === 'email-unchanged') return t('account.change.unchanged')
    if (kind === 'email-changed') return t('account.change.changed')
    if (kind === 'no-email') return t('account.change.noEmail')
    if (kind === 'email-unavailable') return t('auth.code.unavailable')
    // The one code expired, was used or had too many wrong tries: only a new one helps.
    if (wrongCodes(error).some((w) => w.field === 'code' && w.sendNew)) {
      return t('account.change.sendNewOne')
    }
    // UPT was unlinked (or linked) since the codes were sent: the codes asked for changed.
    if (kind === 'current-code-required') return t('account.change.startAgain')
    // Not the server's answer and not the connection: the phone.
    if (!(error instanceof ApiError) && !isUnreachable(error)) return t('account.change.failed')
    return null
  }

  const send = async (email: string): Promise<Sent> => {
    const answer = await startEmailChange(email)
    return { sent: codeSent(email, answer), email, currentRequired: answer.currentCodeRequired }
  }

  return (
    <Steps step={sent ? 'code' : 'email'} direction={sent ? 1 : -1}>
      {!sent ? (
        <>
          <EmailStep
            title={title}
            about={about}
            send={async (email) => {
              const next = await send(email)
              pending.current = next
              return next.sent
            }}
            describe={describe}
            onSent={() => setSent(pending.current)}
            onBack={onCancel}
          />
          {aside}
        </>
      ) : !sent.currentRequired ? (
        <CodeStep
          sent={sent.sent}
          title={t('account.change.codeTitle')}
          resend={async () => (await send(sent.email)).sent}
          verify={async (code) => onChanged(await verifyEmailChange({ email: sent.email, code }))}
          describe={describe}
          otherLabel={t('auth.code.otherEmail')}
          onResent={(next) => setSent({ ...sent, sent: next })}
          onBack={() => setSent(null)}
        />
      ) : (
        <TwoCodesStep
          sent={sent}
          current={current}
          resend={() => send(sent.email)}
          describe={describe}
          onChanged={onChanged}
          onResent={setSent}
          onBack={() => setSent(null)}
        />
      )}
    </Steps>
  )
}

type Field = CodeField

/**
 * Both codes at once: from the new address and from the current one. Sent as soon as both have six
 * digits. A wrong one is cleared and marked, and the right one stays (the API keeps it usable).
 */
function TwoCodesStep({
  sent,
  current,
  resend,
  describe,
  onChanged,
  onResent,
  onBack,
}: {
  sent: Sent
  current: string
  resend: () => Promise<Sent>
  describe: (error: unknown) => string | null
  onChanged: (me: Me) => void
  onResent: (sent: Sent) => void
  onBack: () => void
}) {
  const { t } = useTranslation()
  const messages = useCodeMessages()
  const [codes, setCodes] = useState<Record<Field, string>>({ code: '', currentCode: '' })
  const [wrong, setWrong] = useState<Partial<Record<Field, string>>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [sending, setSending] = useState(false)
  // A burned code can't be used any more: its field waits for new codes.
  const [burned, setBurned] = useState<Partial<Record<Field, boolean>>>({})
  const [now, setNow] = useState(() => Date.now())
  const newInput = useRef<TextInput>(null)
  const currentInput = useRef<TextInput>(null)
  const wait = Math.max(0, Math.ceil((sent.sent.resendAt - now) / 1000))

  async function check(next: Record<Field, string>) {
    if (checking) return
    setChecking(true)
    setProblem(null)
    setWrong({})
    try {
      onChanged(
        await verifyEmailChange({
          email: sent.email,
          code: next.code,
          currentCode: next.currentCode,
        }),
      )
    } catch (error) {
      // Each wrong code says its own state (api #78): send new codes, or check the code.
      const listed = wrongCodes(error)
      if (listed.length > 0) {
        // One code needs new codes: retyping the other can't help (both are needed, and new codes
        // replace both), so a mistyped one says so too and takes no focus.
        const spent = listed.some((w) => w.sendNew)
        setWrong(
          Object.fromEntries(
            listed.map(({ field, sendNew }) => [
              field,
              sendNew
                ? t('account.change.sendNew')
                : spent
                  ? t('account.change.wrongSendNew')
                  : t('account.change.wrong'),
            ]),
          ),
        )
        setBurned((before) => ({
          ...before,
          ...Object.fromEntries(listed.filter((w) => w.sendNew).map((w) => [w.field, true])),
        }))
        setCodes((before) => ({
          ...before,
          ...Object.fromEntries(listed.map((w) => [w.field, ''])),
        }))
        const open = spent ? undefined : listed[0]?.field
        if (open) (open === 'code' ? newInput : currentInput).current?.focus()
      } else {
        setProblem(messages.verifyProblem(error, describe))
      }
      setChecking(false)
    }
  }

  function change(field: Field, digits: string) {
    if (checking) return
    const next = { ...codes, [field]: digits }
    setCodes(next)
    if (wrong[field]) setWrong({ ...wrong, [field]: undefined })
    if (next.code.length === CODE_DIGITS && next.currentCode.length === CODE_DIGITS) {
      void check(next)
    } else if (field === 'code' && digits.length === CODE_DIGITS) {
      currentInput.current?.focus()
    }
  }

  async function again() {
    if (sending || wait > 0) return
    setSending(true)
    setProblem(null)
    setWrong({})
    try {
      const next = await resend()
      setCodes({ code: '', currentCode: '' })
      setBurned({})
      setNow(Date.now())
      onResent(next)
      newInput.current?.focus()
    } catch (error) {
      setProblem(messages.sendProblem(error, describe))
    } finally {
      setSending(false)
    }
  }

  // The resend countdown, ticking once a second until it reaches 0.
  useEffect(() => {
    if (wait === 0) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [wait])

  return (
    <View style={styles.step}>
      <BackLink onPress={onBack} />
      <StepHeader
        title={t('account.change.twoCodesTitle')}
        about={t('account.change.twoCodesAbout', {
          email: sent.email,
          current,
          minutes: sent.sent.expiresInMinutes,
        })}
      />
      <CodeInput
        inputRef={newInput}
        label={t('account.change.codeFrom', { email: sent.email })}
        value={codes.code}
        onChange={(digits) => change('code', digits)}
        problem={wrong.code ?? null}
        editable={!burned.code}
        autoFocus
      />
      <CodeInput
        inputRef={currentInput}
        label={t('account.change.codeFrom', { email: current })}
        value={codes.currentCode}
        onChange={(digits) => change('currentCode', digits)}
        problem={wrong.currentCode ?? null}
        editable={!burned.currentCode}
      />
      {problem ? (
        <Banner tone="error" alert>
          {problem}
        </Banner>
      ) : null}
      <View style={styles.actions}>
        {/* Both fields full and no check running (after a dropped connection, say): check again. */}
        <Button
          label={checking ? t('auth.code.checking') : t('account.change.check')}
          size="lg"
          disabled={
            checking || codes.code.length < CODE_DIGITS || codes.currentCode.length < CODE_DIGITS
          }
          loading={checking}
          onPress={() => void check(codes)}
        />
        <Button
          label={
            wait > 0 ? t('account.change.resendIn', { seconds: wait }) : t('account.change.resend')
          }
          variant="tonal"
          icon="refresh"
          loading={sending}
          disabled={wait > 0 || checking}
          onPress={() => void again()}
        />
        <Button
          label={t('auth.code.otherEmail')}
          variant="text"
          disabled={checking}
          onPress={onBack}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { gap: space.lg },
  actions: { gap: space.sm },
})
