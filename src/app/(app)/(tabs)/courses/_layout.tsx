import { Stack } from 'expo-router'

import { color } from '@/theme'

/**
 * The Courses tab's own stack: the list, then a course page, with the nav bar staying. A course
 * page grows out of its row (the Flight layer, `flown`), or slides in from a link or search.
 */
export default function CoursesLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.surface },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen
        name="[courseId]"
        options={({ route }) => ({
          animation: (route.params as { flown?: string } | undefined)?.flown
            ? 'none'
            : 'slide_from_right',
        })}
      />
    </Stack>
  )
}
