import { useEffect, useState } from 'react'
import { View, type LayoutChangeEvent } from 'react-native'
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Line, Path } from 'react-native-svg'

const AnimatedPath = Animated.createAnimatedComponent(Path)

const AMP = 3
const WAVE = 24
const H = 12

/**
 * M3's wavy progress indicator (the web's `WavyProgress`): the done part a wave in the live colour
 * that travels while something is on (the phase moves on the UI thread), the rest a flat track
 * with the stop dot. Still under reduced motion. One TalkBack element: "Progress, 42 minutes left".
 */
export function WavyProgress({
  value,
  label,
  valueText,
  tint,
  track,
}: {
  /** 0 to 1. */
  value: number
  label: string
  valueText: string
  tint: string
  track: string
}) {
  const reduced = useReducedMotion()
  const [w, setW] = useState(0)
  const phase = useSharedValue(0)
  useEffect(() => {
    if (reduced) {
      phase.set(0)
      return
    }
    phase.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.linear }), -1, false))
  }, [reduced, phase])
  const done = Math.max(0, Math.min(1, value)) * w
  const props = useAnimatedProps(() => {
    let d = ''
    const shift = phase.get() * WAVE
    for (let x = 0; x <= done; x += 2) {
      const y = H / 2 + AMP * Math.sin(((x + shift) / WAVE) * 2 * Math.PI)
      d += `${x === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(2)}`
    }
    return { d: d || 'M0 0' }
  })
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100), text: valueText }}
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
      style={{ height: H }}
    >
      {w > 0 ? (
        <Svg width={w} height={H}>
          <Line
            x1={done + 6}
            y1={H / 2}
            x2={w - 4}
            y2={H / 2}
            stroke={track}
            strokeWidth={4}
            strokeLinecap="round"
          />
          <Circle cx={w - 2} cy={H / 2} r={2} fill={tint} />
          <AnimatedPath
            animatedProps={props}
            stroke={tint}
            strokeWidth={4}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      ) : null}
    </View>
  )
}
