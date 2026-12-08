import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError, isUnreachable, problemType } from '@/api/client'
import { signInWithUpt, useSession } from '@/auth'
import { waitMinutes } from '@/auth/CodeFlow'
import { EmailSignIn } from '@/auth/EmailSignIn'
import { UptReconnect } from '@/auth/UptReconnect'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { openLink } from '@/components/openLink'
import { ShapeBadge } from '@/components/Shape'
import { Steps } from '@/components/Steps'
import { Text } from '@/components/Text'
import { privacyUrl } from '@/config'
import { color, space, type } from '@/theme'

type Step = 'start' | 'email' | 'reconnect'

/**
 * Signing in, on its own screen (the web's D `SignInScreen`, phone size): "Continue with UPT"
 * first (it makes the account and links UPT in one go), then "Continue with email" (a 6-digit
 * code; UPT can be linked later). Says why the student was signed out, and why a UPT sign-in
 * didn't finish. The email steps and reconnecting an unlinked UPT account come in on the shared
 * X axis; Back returns the same way.
 */
export default function SignInScreen() {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const { notice } = useSession()
  const [step, setStep] = useState<Step>('start')
  const [direction, setDirection] = useState<1 | -1>(1)
  // A UPT account the student unlinked: reconnect it, or make a new account (`UptReconnect`).
  const [unlinked, setUnlinked] = useState<{ accessToken: string; emailHint: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [noticeShown, setNoticeShown] = useState(true)

  const go = (next: Step) => {
    setDirection(next === 'start' ? -1 : 1)
    setStep(next)
  }

  async function continueWithUpt() {
    setBusy(true)
    setProblem(null)
    try {
      const outcome = await signInWithUpt()
      // Signed in (the root layout moves on from here), or the student closed Microsoft's page.
      if (outcome.kind === 'previouslyLinked') {
        setUnlinked(outcome)
        go('reconnect')
      }
    } catch (error) {
      const kind = problemType(error)
      console.warn('[auth] UPT sign-in failed:', kind ?? (error instanceof Error ? error.name : ''))
      setProblem(
        kind === 'microsoft-token-invalid'
          ? t('auth.uptRefused')
          : error instanceof ApiError && error.status === 503
            ? t('auth.uptUnavailable')
            : error instanceof ApiError && error.status === 429
              ? t('auth.code.tooManyTries', { minutes: waitMinutes(error) })
              : isUnreachable(error)
                ? t('auth.unreachable')
                : error instanceof ApiError
                  ? t('auth.failed')
                  : // Microsoft's page or its token exchange: its own reason helps.
                    `${t('auth.failed')} (${error instanceof Error ? error.message.slice(0, 80) : ''})`,
      )
    } finally {
      setBusy(false)
    }
  }

  const start = (
    <View style={styles.step}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[type.headlineM, styles.ink]}>
          {t('auth.signInTitle')}
        </Text>
        <Text style={[type.bodyL, styles.muted]}>{t('auth.signInSubtitle')}</Text>
      </View>
      {notice && noticeShown ? (
        <Banner
          tone={notice === 'accountGone' ? 'success' : 'info'}
          onDismiss={() => setNoticeShown(false)}
          dismissLabel={t('common.dismiss')}
        >
          {t(`auth.notice.${notice}`)}
        </Banner>
      ) : null}
      {problem ? (
        <Banner
          tone="error"
          alert
          onDismiss={() => setProblem(null)}
          dismissLabel={t('common.dismiss')}
        >
          {problem}
        </Banner>
      ) : null}
      <View style={styles.choice}>
        <Button
          label={t('auth.continueWithUpt')}
          size="lg"
          icon="school"
          loading={busy}
          onPress={() => void continueWithUpt()}
        />
        <Text style={[type.bodyS, styles.muted, styles.center]} accessibilityLiveRegion="polite">
          {busy ? t('auth.uptWaiting') : t('auth.uptWhy')}
        </Text>
      </View>
      <View style={styles.choice}>
        <Button
          label={t('auth.continueWithEmail')}
          size="lg"
          variant="tonal"
          icon="mail"
          onPress={() => {
            setProblem(null)
            go('email')
          }}
        />
        <Text style={[type.bodyS, styles.muted, styles.center]}>{t('auth.emailWhy')}</Text>
      </View>
    </View>
  )

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xl },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.brandRow}>
        <View
          style={styles.brand}
          accessible
          focusable={false}
          accessibilityLabel={t('auth.brand')}
        >
          <ShapeBadge shape="cookie9" size={44} fill={color.primaryContainer}>
            <Text style={[type.titleM, styles.mark]} maxFontSizeMultiplier={1}>
              {'cp'}
            </Text>
          </ShapeBadge>
          <Text style={[type.titleL, styles.ink]}>{t('auth.brand')}</Text>
        </View>
        <View style={styles.language}>
          <LanguageSwitch short />
        </View>
      </View>
      <View style={styles.body}>
        <Steps step={step} direction={direction}>
          {step === 'email' ? (
            <EmailSignIn onCancel={() => go('start')} />
          ) : step === 'reconnect' && unlinked ? (
            <UptReconnect
              accessToken={unlinked.accessToken}
              emailHint={unlinked.emailHint}
              onCancel={() => {
                setUnlinked(null)
                go('start')
              }}
            />
          ) : (
            start
          )}
        </Steps>
      </View>
      <Text style={[type.bodyS, styles.muted, styles.footer]}>
        {`${t('auth.unofficial')} `}
        <Text
          accessibilityRole="link"
          style={[type.bodyS, styles.link]}
          onPress={() => openLink(privacyUrl)}
        >
          {t('auth.privacy')}
        </Text>
      </Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { flexGrow: 1, paddingHorizontal: space.xl, gap: space.xl },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  mark: { color: color.onPrimaryContainer, fontFamily: 'RobotoFlex-Bold' },
  language: { width: 120 },
  body: { flex: 1, paddingTop: space.md },
  step: { gap: space.lg },
  header: { gap: space.sm, marginBottom: space.sm },
  choice: { gap: space.sm },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  center: { textAlign: 'center' },
  footer: { marginTop: space.lg },
  link: { color: color.primary, textDecorationLine: 'underline' },
})
