import { Stack } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { color } from '@/theme'

/**
 * Timetable setup: programme (index) → year and group → subjects, one screen per step, full screen
 * with no nav bar. Steps move along the horizontal axis, and system Back goes to the previous step.
 * The status bar sits on the surface: the steps scroll under it, and without this their text ran
 * into its icons.
 */
export default function SetupLayout() {
  const insets = useSafeAreaInsets()
  return (
    <View style={styles.fill}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: color.surface },
          animation: 'slide_from_right',
        }}
      />
      <View pointerEvents="none" style={[styles.statusBar, { height: insets.top }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: color.surface },
})
