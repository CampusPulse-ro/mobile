import { useEffect, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'

import { ApiError, isUnreachable, problemType } from '@/api/client'
import { ActionButton } from '@/assignments/parts'
import { color, radius, space, type } from '@/design/legacy'

import { wrongCodes } from './refusals'

/**
 * The steps every one-time-code flow shares: signing in by email, reconnecting a UPT account, and
 * adding an email to an account. An address (`EmailStep`), then the 6-digit code (`CodeStep`). Each
 * flow passes its own API calls, and a `describe` for the errors only it has.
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
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      <Text style={styles.about}>{about}</Text>
      <TextInput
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
        placeholderTextColor={color.inkMuted}
        accessibilityLabel={t('auth.email.label')}
        style={[styles.input, problem !== null && styles.inputProblem]}
      />
      {problem ? (
        <Text accessibilityLiveRegion="polite" style={styles.problem}>
          {problem}
        </Text>
      ) : null}
      <ActionButton
        label={busy ? t('auth.email.sending') : t('auth.email.send')}
        busy={busy}
        disabled={email.trim() === ''}
        onPress={() => void submit()}
      />
    </View>
  )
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
      // Done: whoever opened this step moves on.
    } catch (error) {
      setCode('')
      // Burned, or (a change-email code, api #78) expired: only a new code helps.
      const spent =
        problemType(error) === 'code-burned' ||
        wrongCodes(error).some((w) => w.field === 'code' && w.sendNew)
      if (spent) setBurned(true)
      setProblem(messages.verifyProblem(error, describe))
      setChecking(false)
      if (!spent && problemType(error) === 'invalid-code') input.current?.focus()
    }
  }

  function change(value: string) {
    // The field stays editable while a code is checked (Android would close the keyboard), but
    // ignores typing until the answer is in.
    if (checking) return
    // A pasted "123 456" or "123-456" is still the code.
    const digits = value.replace(/\D/g, '').slice(0, CODE_LENGTH)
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
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      <Text style={styles.about}>
        {t('auth.code.about', { email: sent.to, minutes: sent.expiresInMinutes })}
      </Text>
      <TextInput
        ref={input}
        value={code}
        onChangeText={change}
        editable={!burned}
        autoFocus
        keyboardType="number-pad"
        autoComplete={Platform.OS === 'ios' ? 'one-time-code' : 'off'}
        textContentType="oneTimeCode"
        returnKeyType="done"
        placeholder={'0'.repeat(CODE_LENGTH)}
        placeholderTextColor={color.inkMuted}
        accessibilityLabel={t('auth.code.label')}
        accessibilityState={{ busy: checking, disabled: checking || burned }}
        style={[styles.input, styles.code, problem !== null && styles.inputProblem]}
      />
      {checking ? (
        <Text accessibilityLiveRegion="polite" style={styles.about}>
          {t('auth.code.checking')}
        </Text>
      ) : null}
      {problem ? (
        <Text accessibilityLiveRegion="polite" style={styles.problem}>
          {problem}
        </Text>
      ) : null}
      {note && !problem ? (
        <Text accessibilityLiveRegion="polite" style={styles.about}>
          {note}
        </Text>
      ) : null}
      <Text style={styles.small}>{t('auth.code.spam')}</Text>
      <ActionButton
        label={wait > 0 ? t('auth.code.resendIn', { seconds: wait }) : t('auth.code.resend')}
        variant={burned ? 'primary' : 'secondary'}
        busy={sending}
        disabled={wait > 0 || checking}
        onPress={() => void again()}
      />
      <ActionButton label={otherLabel} variant="secondary" disabled={checking} onPress={onBack} />
    </View>
  )
}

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
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(text) => onChange(codeDigits(text))}
        editable={editable}
        autoFocus={autoFocus}
        keyboardType="number-pad"
        autoComplete={Platform.OS === 'ios' ? 'one-time-code' : 'off'}
        textContentType="oneTimeCode"
        placeholder={'0'.repeat(CODE_LENGTH)}
        placeholderTextColor={color.inkMuted}
        accessibilityLabel={label}
        style={[styles.input, styles.code, problem !== null && styles.inputProblem]}
      />
      {problem ? (
        <Text accessibilityLiveRegion="polite" style={styles.problem}>
          {problem}
        </Text>
      ) : null}
    </View>
  )
}

export function BackLink({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('auth.back')}
      onPress={onPress}
      hitSlop={space.sm}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
    >
      <Text style={styles.backText}>{`‹ ${t('auth.back')}`}</Text>
    </Pressable>
  )
}

export const codeStyles = StyleSheet.create({
  step: { gap: space.md },
  heading: { ...type.heading, color: color.ink },
  about: { ...type.bodySmall, color: color.inkSoft },
  problem: { ...type.bodySmall, color: color.warn },
})

const styles = StyleSheet.create({
  ...codeStyles,
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  backText: { ...type.label, color: color.accent },
  pressed: { opacity: 0.7 },
  field: { gap: space.sm },
  label: { ...type.label, color: color.ink },
  small: { ...type.caption, color: color.inkMuted },
  input: {
    ...type.body,
    minHeight: 48,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
    color: color.ink,
  },
  inputProblem: { borderColor: color.warn },
  code: { ...type.heading, letterSpacing: 8, textAlign: 'center' },
})
