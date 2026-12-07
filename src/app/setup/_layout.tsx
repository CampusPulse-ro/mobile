import { Stack } from 'expo-router'

import { color } from '@/theme'

/**
 * Timetable setup: programme (index) → year and group → subjects, one screen per step, full screen
 * with no nav bar. Steps move along the horizontal axis, and system Back goes to the previous step.
 */
export default function SetupLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.surface },
        animation: 'slide_from_right',
      }}
    />
  )
}
