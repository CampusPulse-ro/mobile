import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

/**
 * The app's haptic vocabulary, on Android's own haptic primitives (the phone's tuned feel, no
 * vibrate permission). Never on scrolling, tab switches, opening or closing sheets and screens,
 * ordinary page swipes or polling; never the only sign of something (each has a visible and spoken
 * counterpart).
 */
export type HapticKind =
  | 'selection'
  | 'toggleOn'
  | 'toggleOff'
  | 'success'
  | 'reject'
  | 'longPress'
  | 'dragStart'
  | 'dragEnd'
  | 'threshold'

const ANDROID: Record<HapticKind, Haptics.AndroidHaptics> = {
  selection: Haptics.AndroidHaptics.Segment_Tick,
  toggleOn: Haptics.AndroidHaptics.Toggle_On,
  toggleOff: Haptics.AndroidHaptics.Toggle_Off,
  success: Haptics.AndroidHaptics.Confirm,
  reject: Haptics.AndroidHaptics.Reject,
  longPress: Haptics.AndroidHaptics.Long_Press,
  dragStart: Haptics.AndroidHaptics.Drag_Start,
  dragEnd: Haptics.AndroidHaptics.Gesture_End,
  threshold: Haptics.AndroidHaptics.Segment_Frequent_Tick,
}

export function haptic(kind: HapticKind): void {
  if (Platform.OS === 'android') {
    void Haptics.performAndroidHapticsAsync(ANDROID[kind]).catch(() => undefined)
  } else if (kind === 'success') {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
  } else if (kind === 'reject') {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined)
  } else {
    void Haptics.selectionAsync().catch(() => undefined)
  }
}
