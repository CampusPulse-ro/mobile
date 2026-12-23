import { useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Line, Path } from 'react-native-svg'

import { useLoop } from '@/design/useLoop'

const wave = () => withRepeat(withTiming(1, { duration: 1600, easing: Easing.linear }), -1, false)

const AMP = 3
const WAVE = 24
const H = 12
const LINE = 4

/** How far the wave is from the middle, so many waves along. */
const heightAt = (waves: number) => {
  'worklet'
  return AMP * Math.sin(waves * 2 * Math.PI)
}
const waveOf = (width: number) => {
  const points: string[] = []
  for (let x = 0; x <= width; x += 2)
    points.push(`${x.toFixed(1)} ${(H / 2 + heightAt(x / WAVE)).toFixed(2)}`)
  return `M${points.join('L')}`
}

/**
 * M3's wavy progress indicator (the web's `WavyProgress`): the done part a wave in the live colour
 * that travels while something is on (moved on the UI thread), the rest a flat track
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
  useLoop(phase, 0, wave, !reduced)
  const done = Math.max(0, Math.min(1, value)) * w
  // One wave too many, drawn once: it travels by moving, which costs next to nothing per frame.
  const travel = useAnimatedStyle(() => ({ transform: [{ translateX: -phase.get() * WAVE }] }))
  const first = useAnimatedStyle(() => ({ transform: [{ translateY: heightAt(phase.get()) }] }))
  const last = useAnimatedStyle(() => ({
    transform: [{ translateY: heightAt(phase.get() + done / WAVE) }],
  }))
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
            strokeWidth={LINE}
            strokeLinecap="round"
          />
          <Circle cx={w - 2} cy={H / 2} r={2} fill={tint} />
        </Svg>
      ) : null}
      {done > 0 ? (
        <>
          <View style={[styles.done, { width: done }]}>
            <Animated.View style={travel}>
              <Svg width={done + WAVE} height={H}>
                <Path d={waveOf(done + WAVE)} stroke={tint} strokeWidth={LINE} fill="none" />
              </Svg>
            </Animated.View>
          </View>
          {/* The line's round ends, where the wave is cut. */}
          <Animated.View style={[styles.cap, { backgroundColor: tint }, first]} />
          <Animated.View
            style={[styles.cap, { left: done - LINE / 2, backgroundColor: tint }, last]}
          />
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  done: { position: 'absolute', left: 0, top: 0, height: H, overflow: 'hidden' },
  cap: {
    position: 'absolute',
    left: -LINE / 2,
    top: (H - LINE) / 2,
    width: LINE,
    height: LINE,
    borderRadius: LINE / 2,
  },
})
