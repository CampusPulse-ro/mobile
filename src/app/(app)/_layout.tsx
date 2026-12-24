import { Stack } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { LiveBar } from '@/components/LiveBar'
import { useLiveBarHeight } from '@/components/Snackbar'
import { NotSentNotice } from '@/messages/NotSentNotice'
import { QuizCountdown } from '@/quiz/attempt/QuizCountdown'
import { color } from '@/theme'

/** A link straight to a pushed screen (Profile after Campus Virtual) still has the tabs beneath. */
export const unstable_settings = { initialRouteName: '(tabs)' }

/**
 * Signed in, with a group: the tabs, and the screens pushed over them (Profile, an activity,
 * deadlines, email changes). Pushed screens arrive with no animation of their own: a flight from
 * what was tapped brings them in (the Flight layer), or a shared-axis push when there is none.
 */
export default function AppLayout() {
  const live = useLiveBarHeight()
  return (
    <View style={styles.fill}>
      <Stack
        screenOptions={{
          headerShown: false,
          // A pushed screen ends above the live bar; the tabs do above their nav bar (their layout).
          contentStyle: { backgroundColor: color.surface, paddingBottom: live },
          animation: 'fade_from_bottom',
        }}
      >
        <Stack.Screen
          name="(tabs)"
          options={{ animation: 'none', contentStyle: { backgroundColor: color.surface } }}
        />
        <Stack.Screen name="profile/index" options={{ animation: 'none' }} />
        <Stack.Screen name="profile/native" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="profile/storage" options={{ animation: 'slide_from_right' }} />
        {/* A row's flight brings it in (`flown`); a link or a notification slides it in. */}
        <Stack.Screen
          name="activity/[cmid]"
          options={({ route }) => ({
            animation: (route.params as { flown?: string } | undefined)?.flown
              ? 'none'
              : 'slide_from_right',
          })}
        />
        <Stack.Screen
          name="quiz/[cmid]/review/[attemptId]"
          options={{ animation: 'slide_from_right' }}
        />
        <Stack.Screen
          name="questionnaire/[cmid]/[submissionId]"
          options={{ animation: 'slide_from_right' }}
        />
        <Stack.Screen name="notifications" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="conversation/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="file/[fileId]" options={{ animation: 'slide_from_right' }} />
      </Stack>
      {/* Over every screen of the signed-in app: it lives as long as what it shows. */}
      <LiveBar />
      <QuizCountdown />
      <NotSentNotice />
    </View>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
