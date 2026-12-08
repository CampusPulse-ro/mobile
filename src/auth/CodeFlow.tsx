import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard, Platform, StyleSheet, View, type TextInput } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated'

import { ApiError, isUnreachable, problemType } from '@/api/client'
import { Button } from '@/components/Button'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { haptic } from '@/design/haptics'
import { springs } from '@/design/motion'
import { color, space, type } from '@/theme'

import { wrongCodes } from './refusals'

/**
 * The steps every one-time-code flow shares: signing in by email, reconnecting a UPT account, and
 * adding an email to an account. An address (`EmailStep`), then the 6-digit code (`CodeStep`). Each
 * flow passes its own API calls, and a `describe` for the errors only it has. In D: a headline,
 * D's text field, a wrong code shakes the field with the `reject` haptic.
 */

const CODE_LENGTH = 6
const LOOKS_LIKE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** A code on its way: where to (an address, or a masked one), and its timings. */
export type CodeSent = { to: string; expiresInMinutes: number; resendAt: number }

export function codeSent(
  to: string,
  answer: { expiresInSeconds: number; resendAfterSeconds: number },
): CodeSent {
  return {
    to,
    expiresInMinutes: Math.max(1, Math.round(answer.expiresInSeconds / 60)),
    resendAt: Date.now() + answer.resendAfterSeconds * 1000,
  }
}

/** An error a flow explains itself (`email-in-use`, `already-linked`…), or null for the shared ones. */
type Describe = (error: unknown) => string | null

/** Minutes to wait, from a 429's `Retry-After` (a minute when it doesn't say). */
export function waitMinutes(error: unknown): number {
  const seconds = error instanceof ApiError ? (error.retryAfter ?? 60) : 60
  return Math.max(1, Math.ceil(seconds / 60))
}

/** The shared messages: why a code couldn't be sent, or why one was refused. */
export function useCodeMessages() {
  const { t } = useTranslation()
  // The server's own failure, no connection, or something on the phone (storage after a valid
  // code, an unexpected answer): each says so.
  const fallback = (error: unknown) =>
    error instanceof ApiError
      ? t('api.serverError')
      : isUnreachable(error)
        ? t('auth.unreachable')
        : t('auth.failed')
  return {
    sendProblem: (error: unknown, describe?: Describe): string => {
      const own = describe?.(error)
      if (own) return own
      const kind = problemType(error)
      if (kind === 'invalid-email') return t('auth.email.invalid')
      if (kind === 'too-many-codes') return t('auth.email.tooMany', { minutes: waitMinutes(error) })
      if (error instanceof ApiError && error.status === 429) {
        return t('auth.email.tooManyNetwork', { minutes: waitMinutes(error) })
      }
      if (error instanceof ApiError && error.status === 503) return t('auth.email.unavailable')
      return fallback(error)
    },
    verifyProblem: (error: unknown, describe?: Describe): string => {
      const own = describe?.(error)
      if (own) return own
      const kind = problemType(error)
      if (kind === 'code-burned') return t('auth.code.burned')
      if (kind === 'invalid-code') return t('auth.code.invalid')
      if (error instanceof ApiError && error.status === 429) {
        return t('auth.code.tooManyTries', { minutes: waitMinutes(error) })
      }
      return fallback(error)
    },
  }
}

/** A step's headline and what it's about (the web's step header). */
export function StepHeader({ title, about }: { title: string; about?: ReactNode }) {
  return (
    <View style={styles.header}>
      <Text accessibilityRole="header" style={[type.headlineS, styles.ink]}>
        {title}
      </Text>
      {about ? <Text style={[type.bodyL, styles.muted]}>{about}</Text> : null}
    </View>
  )
}

/** An address to send a code to: `send` sends it and resolves where it went. */
export function EmailStep({
  title,
  about,
  send,
  describe,
  onSent,
  onBack,
}: {
  title: string
  about: string
  send: (email: string) => Promise<CodeSent>
  describe?: Describe
  onSent: (sent: CodeSent, email: string) => void
  onBack: () => void
}) {
  const { t } = useTranslation()
  const messages = useCodeMessages()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function submit() {
    const address = email.trim()
    if (busy) return
    if (!LOOKS_LIKE_EMAIL.test(address)) {
      setProblem(t('auth.email.invalid'))
      return
    }
    setProblem(null)
    setBusy(true)
    try {
      onSent(await send(address), address)
    } catch (error) {
      setProblem(messages.sendProblem(error, describe))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.step}>
      <BackLink onPress={onBack} />
      <StepHeader title={title} about={about} />
      <TextField
        label={t('auth.email.label')}
        value={email}
        onChangeText={(value) => {
          setEmail(value)
          setProblem(null)
        }}
        onSubmitEditing={() => void submit()}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        returnKeyType="send"
        placeholder={t('auth.email.placeholder')}
        error={problem}
      />
      <Button
        label={busy ? t('auth.email.sending') : t('auth.email.send')}
        size="lg"
        loading={busy}
        disabled={email.trim() === ''}
        onPress={() => void submit()}
      />
    </View>
  )
}

/** Shakes a field three times (4 dp, `spatialFast`) with the `reject` haptic: a code was wrong. */
function useShake() {
  const reduced = useReducedMotion()
  const x = useSharedValue(0)
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }))
  const shake = () => {
    haptic('reject')
    if (reduced) return
    const s = springs.spatialFast
    x.set(
      withSequence(
        withSpring(-4, s),
        withSpring(4, s),
        withSpring(-4, s),
        withSpring(4, s),
        withSpring(-4, s),
        withSpring(0, s),
      ),
    )
  }
  return { style, shake }
}

/**
 * The 6-digit code from the email. Takes a pasted code (spaces and dashes are dropped) and calls
 * `verify` as soon as it has six digits; offers a new code once `sent.resendAt` has passed.
 * `otherLabel` names the way back (another address, or the previous choice).
 */
export function CodeStep({
  sent,
  title,
  resend,
  verify,
  describe,
  otherLabel,
  onResent,
  onBack,
}: {
  sent: CodeSent
  title: string
  resend: () => Promise<CodeSent>
  verify: (code: string) => Promise<void>
  describe?: Describe
  otherLabel: string
  onResent: (sent: CodeSent) => void
  onBack: () => void
}) {
  const { t } = useTranslation()
  const messages = useCodeMessages()
  const [code, setCode] = useState('')
  const [checking, setChecking] = useState(false)
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  // A burned code can't be used any more: only a new one helps.
  const [burned, setBurned] = useState(false)
  const input = useRef<TextInput>(null)
  const shake = useShake()

  // Seconds until another code may be asked for, ticking down once a second.
  const [now, setNow] = useState(() => Date.now())
  const wait = Math.max(0, Math.ceil((sent.resendAt - now) / 1000))
  useEffect(() => {
    if (wait === 0) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [wait])

  async function check(value: string) {
    if (checking) return
    setChecking(true)
    setProblem(null)
    setNote(null)
    try {
      await verify(value)
      // Done: whoever opened this step moves on. The keyboard goes with the field: Android keeps
      // it up over the next screen when the focused field just disappears (sign-in → Today).
      Keyboard.dismiss()
    } catch (error) {
      setCode('')
      // Burned, or (a change-email code, api #78) expired: only a new code helps.
      const spent =
        problemType(error) === 'code-burned' ||
        wrongCodes(error).some((w) => w.field === 'code' && w.sendNew)
      if (spent) setBurned(true)
      setProblem(messages.verifyProblem(error, describe))
      setChecking(false)
      if (problemType(error) === 'invalid-code' || spent) shake.shake()
      if (!spent && problemType(error) === 'invalid-code') input.current?.focus()
    }
  }

  function change(value: string) {
    // The field stays editable while a code is checked (Android would close the keyboard), but
    // ignores typing until the answer is in.
    if (checking) return
    // A pasted "123 456" or "123-456" is still the code.
    const digits = codeDigits(value)
    setCode(digits)
    if (problem && digits.length > 0) setProblem(null)
    if (digits.length === CODE_LENGTH) void check(digits)
  }

  async function again() {
    if (sending || wait > 0) return
    setProblem(null)
    setNote(null)
    setSending(true)
    try {
      const next = await resend()
      setBurned(false)
      setCode('')
      setNote(t('auth.code.resent'))
      // The countdown's clock stopped at 0: restart it from now for the new wait.
      setNow(Date.now())
      onResent(next)
      input.current?.focus()
    } catch (error) {
      setProblem(messages.sendProblem(error, describe))
    } finally {
      setSending(false)
    }
  }

  return (
    <View style={styles.step}>
      <BackLink onPress={onBack} />
      <StepHeader
        title={title}
        about={t('auth.code.about', { email: sent.to, minutes: sent.expiresInMinutes })}
      />
      <Animated.View style={shake.style}>
        <TextField
          ref={input}
          label={t('auth.code.label')}
          value={code}
          onChangeText={change}
          editable={!burned}
          autoFocus
          keyboardType="number-pad"
          autoComplete={ONE_TIME_CODE}
          textContentType="oneTimeCode"
          returnKeyType="done"
          placeholder={'0'.repeat(CODE_LENGTH)}
          maxLength={CODE_LENGTH + 2}
          // Not "disabled" while checking: Android takes focus (and the keyboard) away from a
          // disabled field, and a wrong code would then need a tap before typing again.
          accessibilityState={{ busy: checking, disabled: burned }}
          error={problem}
          hint={checking ? t('auth.code.checking') : (note ?? undefined)}
        />
      </Animated.View>
      <Text style={[type.bodyS, styles.muted]}>{t('auth.code.spam')}</Text>
      <View style={styles.actions}>
        <Button
          label={wait > 0 ? t('auth.code.resendIn', { seconds: wait }) : t('auth.code.resend')}
          variant={burned ? 'filled' : 'tonal'}
          icon="refresh"
          loading={sending}
          disabled={wait > 0 || checking}
          onPress={() => void again()}
        />
        <Button label={otherLabel} variant="text" disabled={checking} onPress={onBack} />
      </View>
    </View>
  )
}

/** Android offers a code it read (from a notification, or an SMS) into a field marked this way. */
const ONE_TIME_CODE = Platform.OS === 'ios' ? 'one-time-code' : 'sms-otp'

/** Keeps a typed or pasted code's digits ("123 456" and "123-456" are still the code). */
export function codeDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, CODE_LENGTH)
}

export const CODE_DIGITS = CODE_LENGTH

/**
 * One 6-digit code field with its label and, under it, what's wrong with it: for a step that asks
 * for two codes at once (changing the email of an account without UPT).
 */
export function CodeInput({
  label,
  value,
  onChange,
  problem,
  editable = true,
  autoFocus = false,
  inputRef,
}: {
  label: string
  value: string
  onChange: (digits: string) => void
  problem: string | null
  editable?: boolean
  autoFocus?: boolean
  inputRef?: RefObject<TextInput | null>
}) {
  return (
    <TextField
      ref={inputRef}
      label={label}
      value={value}
      onChangeText={(text) => onChange(codeDigits(text))}
      editable={editable}
      autoFocus={autoFocus}
      keyboardType="number-pad"
      autoComplete={ONE_TIME_CODE}
      textContentType="oneTimeCode"
      placeholder={'0'.repeat(CODE_LENGTH)}
      maxLength={CODE_LENGTH + 2}
      error={problem}
    />
  )
}

/** The way back from a step: D's text button with the back arrow. */
export function BackLink({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation()
  return (
    <View style={styles.back}>
      <Button label={t('auth.back')} variant="text" icon="arrowBack" onPress={onPress} />
    </View>
  )
}

const styles = StyleSheet.create({
  step: { gap: space.lg },
  header: { gap: space.sm },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  actions: { gap: space.sm },
  back: { alignSelf: 'flex-start', marginLeft: -space.md },
})
