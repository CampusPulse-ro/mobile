import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { color } from '@/theme'

/** The small pulsing dot that means "live" (a ring growing out of it every 2 s). */
export function LiveDot() {
  const reduced = useReducedMotion()
  const t = useSharedValue(0)
  useEffect(() => {
    if (reduced) return
    t.set(withRepeat(withTiming(1, { duration: 2000, easing: Easing.out(Easing.ease) }), -1, false))
  }, [reduced, t])
  const ring = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - t.get()),
    transform: [{ scale: 1 + 2.25 * t.get() }],
  }))
  return (
    <View
      style={styles.box}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {!reduced ? <Animated.View style={[styles.dot, styles.ring, ring]} /> : null}
      <View style={styles.dot} />
    </View>
  )
}

const styles = StyleSheet.create({
  box: { width: 8, height: 8 },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: color.live },
  ring: {},
})
