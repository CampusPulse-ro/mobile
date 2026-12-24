// First: nothing animated may mount before it.
import '@/design/settled'

import { onlineManager, QueryClientProvider } from '@tanstack/react-query'
import { DarkTheme, Stack, ThemeProvider, useRouter } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { ReducedMotionConfig, ReduceMotion } from 'react-native-reanimated'

import { abandonHandIns } from '@/activity/assign/handIns'
import { clearAllStages } from '@/activity/assign/staging'
import { forgetSends } from '@/api/once'
import { ApiError } from '@/api/client'
import { forgetStoredCache, queryClient, tidyStoredCache } from '@/api/queryClient'
import {
  forgetStudentWith,
  loadSession,
  onSessionEnd,
  signOut,
  useSession,
  workOwner,
} from '@/auth'
import { ConnectingAfterUpt } from '@/campusVirtual/ConnectingAfterUpt'
import { SnackbarProvider } from '@/components/Snackbar'
import { stopAllSaving } from '@/files/saveJobs'
import { clearAllFiles, tidyFiles } from '@/files/store'
import { FlightHost } from '@/flight/FlightHost'
import { forgetKept } from '@/forms/kept'
import { forgetPosting } from '@/forums/usePosting'
import { loadSavedLanguage } from '@/i18n'
import { forgetOutbox } from '@/messages/outbox'
import { usePushes } from '@/notifications/usePushes'
import { finishLeavingPush, leavePush, makeChannels, registerForPush } from '@/push'
import { forgetSeenGrades } from '@/activity/assign/Feedback'
import { forgetAttempts } from '@/quiz/attempt/kept'
import { cancelCountdown } from '@/quiz/attempt/QuizCountdown'
import { dropSessions } from '@/quiz/attempt/session'
import { forgetRemindOff } from '@/quiz/RemindSwitch'
import { color } from '@/theme'
import { useSettings } from '@/timetable'
import { forgetShown } from '@/campusVirtual/kept'
import { keepWidgetCurrent } from '@/widget/keep'
import { updateNextClassWidget } from '@/widget/task'

void SplashScreen.preventAutoHideAsync()

export { Crashed as ErrorBoundary } from '@/components/Crashed'

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: color.surface,
    card: color.surfaceContainer,
    text: color.onSurface,
    border: color.outlineVariant,
    primary: color.primary,
  },
}

/** What the app keeps of the student's data: it can all be loaded again. */
async function forgetData() {
  queryClient.clear()
  stopAllSaving()
  dropSessions()
  cancelCountdown()
  clearAllFiles()
  forgetRemindOff()
  forgetSeenGrades()
  forgetShown()
  await forgetStoredCache().catch(() => undefined)
  // The widget too: it reads the stored timetable.
  await updateNextClassWidget()
}

/** What the student wrote or added and that isn't on Campus Virtual: nothing else has it. */
function forgetUnsent() {
  abandonHandIns()
  clearAllStages()
  forgetPosting()
  forgetSends()
  forgetKept()
  dropSessions()
  void forgetAttempts()
  forgetOutbox()
}

// Someone else signs in on this phone: nothing of the one before is left.
forgetStudentWith(async () => {
  forgetUnsent()
  await forgetData()
})
onSessionEnd(() => void leavePush())

export default function RootLayout() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    // A storage call that never answers must not keep the splash up forever.
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 1500))
    void Promise.race([loadSavedLanguage(), timeout]).finally(() => setReady(true))
    void loadSession()
    void finishLeavingPush()
    const stop = onlineManager.subscribe((online) => {
      if (online) void finishLeavingPush()
    })
    // Old or expired rows of the stored cache and kept files, off the startup path.
    const tidy = setTimeout(() => {
      void tidyStoredCache().catch(() => undefined)
      tidyFiles()
    }, 5000)
    return () => {
      stop()
      clearTimeout(tidy)
    }
  }, [])

  // Keep the splash up until the saved language is applied: rendering earlier would
  // flash English at someone who picked Romanian.
  if (!ready) return null

  return (
    <GestureHandlerRootView style={styles.root}>
      <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={theme}>
            <ReducedMotionConfig mode={ReduceMotion.System} />
            <StatusBar style="light" />
            <SnackbarProvider>
              <Routes />
            </SnackbarProvider>
            <ConnectingAfterUpt />
            {/* After the navigator, so a flight draws above every screen. */}
            <FlightHost />
          </ThemeProvider>
        </QueryClientProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}

/**
 * Who sees what: sign-in when signed out; the timetable setup until the student has a group; then
 * the tabs. The splash stays up until that is known.
 */
function Routes() {
  const { status, unread } = useSession()
  const signedIn = status === 'signedIn'
  const settings = useSettings({ enabled: signedIn })

  // No account behind a valid token: deleted, maybe from another device. Sign out and say why.
  const accountGone = settings.error instanceof ApiError && settings.error.status === 404
  useEffect(() => {
    if (accountGone) void signOut('accountGone')
  }, [accountGone])

  useEffect(() => (signedIn ? keepWidgetCurrent() : undefined), [signedIn])

  // Signed out: forget every cached response and every file of the student who left. What they
  // hadn't sent goes too, unless the session ended by itself and it is still theirs.
  useEffect(() => {
    if (status !== 'signedOut' || unread) return
    void forgetData()
    void workOwner().then((owner) => {
      if (owner === null) forgetUnsent()
    })
  }, [status, unread])

  // Settings that can't be read still open the tabs, which say what is missing: the request failed,
  // or it waits for a connection and the phone has no copy (a week old, or of an older version).
  const needsSetup = signedIn && settings.isSuccess && !settings.data.studyGroup
  const phase =
    status === 'loading' || (signedIn && settings.isPending && !settings.isPaused)
      ? 'loading'
      : !signedIn
        ? 'signedOut'
        : needsSetup
          ? 'setup'
          : 'app'

  // The splash covers only the first answer; later loading (right after sign-in) keeps the
  // navigator mounted, so its state isn't thrown away.
  // Set while rendering (React's pattern for state derived from a change), not in an effect.
  const [started, setStarted] = useState(false)
  if (!started && phase !== 'loading') setStarted(true)
  useEffect(() => {
    if (started) void SplashScreen.hideAsync()
  }, [started])

  // Move to the screen the new phase belongs on: the guards alone leave a screen that just became
  // unavailable (sign-in, right after signing in) on the "unmatched route" page. The first
  // answer at launch keeps the URL the app opened with (Profile after a Campus Virtual link).
  const router = useRouter()
  const previous = useRef<string>('loading')
  useEffect(() => {
    if (phase === 'loading' || phase === previous.current) return
    // `previous` skips 'loading', so it is still 'loading' only for the first answer at launch.
    const first = previous.current === 'loading'
    previous.current = phase
    if (phase === 'signedOut') router.replace('/sign-in')
    else if (phase === 'setup') router.replace('/setup')
    else if (!first) router.replace('/')
  }, [phase, router])

  usePushes(phase === 'app')

  // Keep this phone's push token and language fresh at our API: on every launch, once notifications
  // are allowed, and when the student changes the language.
  const { language } = useTranslation().i18n
  useEffect(() => {
    if (phase !== 'app') return
    void makeChannels().catch(() => undefined)
    void registerForPush({ ask: false }).catch(() => undefined)
  }, [phase, language])

  if (!started && phase === 'loading') return null

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.surface } }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !needsSetup}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      {/* Open whenever signed in, so "Pick my group again" can come back to it. */}
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="setup" />
      </Stack.Protected>
    </Stack>
  )
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: color.surface } })
