import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Text, TextInput, View } from 'react-native'

import { ApiError, problemType } from '@/api/client'
import { ActionButton } from '@/assignments/parts'

import { startEmailChange, verifyEmailChange, type Me } from './account'
import {
  BackLink,
  CODE_DIGITS,
  CodeInput,
  codeSent,
  CodeStep,
  codeStyles,
  EmailStep,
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
}: {
  title: string
  about: string
  /** The account's email now, named in the two-code step. */
  current: string
  onChanged: (me: Me) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [sent, setSent] = useState<Sent | null>(null)
  // The last start's whole answer: EmailStep reports only where the code went.
  const pending = useRef<Sent | null>(null)

  const describe = (error: unknown): string | null => {
    const kind = problemType(error)
    if (kind === 'email-in-use') return t('account.emailInUse')
    if (kind === 'email-unchanged') return t('account.change.unchanged')
    if (kind === 'email-changed') return t('account.change.changed')
    if (kind === 'no-email') return t('account.change.noEmail')
    if (kind === 'email-unavailable') return t('auth.code.unavailable')
    return null
  }

  const send = async (email: string): Promise<Sent> => {
    const answer = await startEmailChange(email)
    return { sent: codeSent(email, answer), email, currentRequired: answer.currentCodeRequired }
  }

  if (!sent) {
    return (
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
    )
  }

  if (!sent.currentRequired) {
    return (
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
    )
  }

  return (
    <TwoCodesStep
      sent={sent}
      current={current}
      resend={() => send(sent.email)}
      describe={describe}
      onChanged={onChanged}
      onResent={setSent}
      onBack={() => setSent(null)}
    />
  )
}

type Field = 'code' | 'currentCode'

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
      const kind = problemType(error)
      const listed =
        error instanceof ApiError ? (error.body as { wrongCodes?: unknown }).wrongCodes : null
      const fields = (Array.isArray(listed) ? listed : []).filter(
        (field): field is Field => field === 'code' || field === 'currentCode',
      )
      if (fields.length > 0) {
        const burned = (field: Field) =>
          kind === (field === 'code' ? 'code-burned' : 'current-code-burned')
        setWrong(
          Object.fromEntries(
            fields.map((field) => [
              field,
              burned(field) ? t('account.change.burned') : t('account.change.wrong'),
            ]),
          ),
        )
        setCodes((before) => ({ ...before, ...Object.fromEntries(fields.map((f) => [f, ''])) }))
        ;(fields.includes('code') ? newInput : currentInput).current?.focus()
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
    <View style={codeStyles.step}>
      <BackLink onPress={onBack} />
      <Text accessibilityRole="header" style={codeStyles.heading}>
        {t('account.change.twoCodesTitle')}
      </Text>
      <Text style={codeStyles.about}>
        {t('account.change.twoCodesAbout', {
          email: sent.email,
          current,
          minutes: sent.sent.expiresInMinutes,
        })}
      </Text>
      <CodeInput
        inputRef={newInput}
        label={t('account.change.codeFrom', { email: sent.email })}
        value={codes.code}
        onChange={(digits) => change('code', digits)}
        problem={wrong.code ?? null}
        autoFocus
      />
      <CodeInput
        inputRef={currentInput}
        label={t('account.change.codeFrom', { email: current })}
        value={codes.currentCode}
        onChange={(digits) => change('currentCode', digits)}
        problem={wrong.currentCode ?? null}
      />
      {checking ? (
        <Text accessibilityLiveRegion="polite" style={codeStyles.about}>
          {t('auth.code.checking')}
        </Text>
      ) : null}
      {problem ? (
        <Text accessibilityLiveRegion="polite" style={codeStyles.problem}>
          {problem}
        </Text>
      ) : null}
      <ActionButton
        label={
          wait > 0 ? t('account.change.resendIn', { seconds: wait }) : t('account.change.resend')
        }
        variant="secondary"
        busy={sending}
        disabled={wait > 0 || checking}
        onPress={() => void again()}
      />
      <ActionButton
        label={t('auth.code.otherEmail')}
        variant="secondary"
        disabled={checking}
        onPress={onBack}
      />
    </View>
  )
}
