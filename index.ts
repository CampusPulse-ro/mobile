/**
 * The app's entry: expo-router, plus the home-screen widget's handler, which Android runs as a
 * headless task when the widget needs drawing (the app itself may not be open).
 */
import 'expo-router/entry'

import { Platform } from 'react-native'

if (Platform.OS === 'android') {
  void Promise.all([import('react-native-android-widget'), import('@/widget/task')]).then(
    ([lib, task]) => lib.registerWidgetTaskHandler(task.widgetTaskHandler),
  )
}
