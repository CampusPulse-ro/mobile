import { useEffect } from 'react'
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Path } from 'react-native-svg'

import { color } from '@/theme'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** A check drawn in 0.4 s: something is in (a hand-in, a quiz attempt). */
export function DrawnCheck() {
  const drawn = useSharedValue(0)
  useEffect(() => {
    drawn.set(withTiming(1, { duration: 400, easing: Easing.out(Easing.cubic) }))
  }, [drawn])
  const props = useAnimatedProps(() => ({ strokeDashoffset: 30 * (1 - drawn.get()) }))
  return (
    <Svg width={48} height={48} viewBox="0 0 48 48" accessible={false}>
      <Circle cx={24} cy={24} r={22} fill={color.primaryContainer} />
      <AnimatedPath
        d="M14 25 L21 32 L34 17"
        stroke={color.onPrimaryContainer}
        strokeWidth={4}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeDasharray={30}
        animatedProps={props}
      />
    </Svg>
  )
}
