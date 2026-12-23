import { useEffect, useState } from 'react'
import { type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { useLoop } from '@/design/useLoop'
import { color, radius } from '@/theme'

const breathe = () =>
  withRepeat(withTiming(0.55, { duration: 1200, easing: Easing.inOut(Easing.ease) }), -1, true)

/**
 * A first load's placeholder (the web's `Skeleton`): a static block with a slow opacity pulse
 * (1.2 s, still under reduced motion: it isn't movement). Not a spinner.
 */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const o = useSharedValue(1)
  useLoop(o, 1, breathe)
  const pulse = useAnimatedStyle(() => ({ opacity: o.get() }))
  return (
    <Animated.View
      style={[
        { backgroundColor: color.surfaceContainerHigh, borderRadius: radius.md },
        style,
        pulse,
      ]}
    />
  )
}

/**
 * Whether a loading state should show its skeleton: only after 200 ms (a fast answer never
 * flashes one) and then for at least 400 ms (a skeleton never blinks).
 */
export function useSkeletonGate(loading: boolean): boolean {
  const [shown, setShown] = useState(false)
  const [since, setSince] = useState(0)
  useEffect(() => {
    if (loading && !shown) {
      const timer = setTimeout(() => {
        setShown(true)
        setSince(Date.now())
      }, 200)
      return () => clearTimeout(timer)
    }
    if (!loading && shown) {
      const left = Math.max(0, 400 - (Date.now() - since))
      const timer = setTimeout(() => setShown(false), left)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [loading, shown, since])
  return shown
}
