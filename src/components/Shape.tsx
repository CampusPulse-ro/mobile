import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { fade, springs } from '@/design/motion'
import { loadingSequence, shapePath, type ShapeName } from '@/shared/shapes'
import { color } from '@/theme'

import { badgeText } from './badgeText'
import { Text } from './Text'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** A shape's outline as numbers (x, y pairs in a 100 × 100 box), parsed once per shape. */
const pointsCache = new Map<ShapeName, number[]>()
export function shapePoints(name: ShapeName): number[] {
  const hit = pointsCache.get(name)
  if (hit) return hit
  const nums = shapePath(name).replace(/[MLZ]/g, ' ').trim().split(/\s+/).map(Number)
  pointsCache.set(name, nums)
  return nums
}

/**
 * The path between two shapes at `t` (0 = from, 1 = to; a spring may overshoot a little). Every
 * shape has the same number of points at the same angles, so a morph is each point moving along
 * its ray, the web's model (`shapes.ts`).
 */
function between(from: number[], to: number[], t: number): string {
  'worklet'
  let d = ''
  for (let i = 0; i < from.length; i += 2) {
    const x = from[i] + (to[i] - from[i]) * t
    const y = from[i + 1] + (to[i + 1] - from[i + 1]) * t
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`
  }
  return `${d}Z`
}

/**
 * The signature of the design: a shape from M3 Expressive's library that morphs, and turns a
 * little, when what it stands for changes (the web's `ShapeBadge`). The content sits centred.
 * Under "Remove animations" the shape changes in a 150 ms fade-free swap and doesn't turn.
 */
export function ShapeBadge({
  shape,
  size,
  fill,
  turn = 72,
  children,
}: {
  shape: ShapeName
  size: number
  fill: string
  /** Degrees the outline turns on each morph. */
  turn?: number
  children?: ReactNode
}) {
  const reduced = useReducedMotion()
  const from = useSharedValue(shapePoints(shape))
  const to = useSharedValue(shapePoints(shape))
  const t = useSharedValue(1)
  const rotation = useSharedValue(0)
  // The shape the outline is morphing to (a ref: a morph is a side effect, not state to render).
  const shown = useRef(shape)

  useEffect(() => {
    if (shape === shown.current) return
    shown.current = shape
    const next = shapePoints(shape)
    if (reduced) {
      from.set(next)
      to.set(next)
      t.set(1)
      return
    }
    // Start from wherever the outline is now, so a change mid-morph doesn't jump.
    const now = t.get()
    const a = from.get()
    const b = to.get()
    from.set(a.map((v, i) => v + (b[i] - v) * now))
    to.set(next)
    t.set(0)
    t.set(withSpring(1, springs.spatialDefault))
    rotation.set(withSpring(rotation.get() + turn, springs.spatialSlow))
  }, [shape, reduced, turn, from, to, t, rotation])

  const pathProps = useAnimatedProps(() => ({ d: between(from.get(), to.get(), t.get()) }))
  const turnStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.get()}deg` }] }))

  return (
    <View style={[styles.badge, { width: size, height: size }]}>
      <Animated.View style={[StyleSheet.absoluteFill, turnStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <AnimatedPath animatedProps={pathProps} fill={fill} />
        </Svg>
      </Animated.View>
      {children}
    </View>
  )
}

/** A subject's identity: its colour and its own shape, with the short name inside (`badgeText`). */
export function SubjectAvatar({
  short: name,
  tone,
  shape,
  size = 40,
  past = false,
}: {
  short: string
  /** The subject's colour set, 1 to 8. */
  tone: number
  shape: ShapeName
  size?: number
  past?: boolean
}) {
  const short = badgeText(name)
  const fill = past ? color.surfaceContainerHighest : subjectColor(tone, 'container')
  const ink = past ? color.onSurfaceVariant : subjectColor(tone, 'onContainer')
  return (
    <View
      style={[styles.badge, { width: size, height: size }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
        <Path d={shapePath(shape)} fill={fill} />
      </Svg>
      <Text
        style={[styles.short, { fontSize: short.length > 3 ? 11 : 12, color: ink }]}
        maxFontSizeMultiplier={1.3}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {short}
      </Text>
    </View>
  )
}

/** A subject colour set's roles: `color.subject3`, `color.subject3Container`… */
export function subjectColor(
  tone: number,
  role: 'color' | 'on' | 'container' | 'onContainer',
): string {
  const n = Math.min(8, Math.max(1, Math.round(tone))) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
  switch (role) {
    case 'color':
      return color[`subject${n}`]
    case 'on':
      return color[`onSubject${n}`]
    case 'container':
      return color[`subject${n}Container`]
    case 'onContainer':
      return color[`onSubject${n}Container`]
  }
}

/**
 * M3 Expressive's loading indicator: the shape library cycling and turning, for waits the student
 * started (a first load gets a skeleton). `contained` puts it on a primary-container circle; bare,
 * it takes `tint`. Under "Remove animations" it holds one shape.
 */
export function LoadingIndicator({
  size = 48,
  label,
  contained = true,
  tint = color.onPrimaryContainer,
}: {
  size?: number
  /** Read out by TalkBack; leave it out where the surrounding element already says it. */
  label?: string
  contained?: boolean
  tint?: string
}) {
  const reduced = useReducedMotion()
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (reduced) return
    const timer = setInterval(() => setStep((value) => value + 1), 650)
    return () => clearInterval(timer)
  }, [reduced])
  const shape = loadingSequence[step % loadingSequence.length]
  const a11y = label
    ? {
        accessible: true,
        accessibilityRole: 'progressbar' as const,
        accessibilityLabel: label,
      }
    : {
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants' as const,
      }
  if (!contained)
    return (
      <View {...a11y}>
        <ShapeBadge shape={shape} size={size} fill={tint} turn={140} />
      </View>
    )
  return (
    <View
      {...a11y}
      style={[styles.badge, styles.contained, { width: size, height: size, borderRadius: size }]}
    >
      <ShapeBadge shape={shape} size={Math.round(size * 0.66)} fill={tint} turn={140} />
    </View>
  )
}

/** Fades a view in after a flight or a load (effectsDefault), or at once under reduced motion. */
export function useFadeIn(visible: boolean) {
  const reduced = useReducedMotion()
  const opacity = useSharedValue(visible ? 1 : 0)
  useEffect(() => {
    opacity.set(
      reduced
        ? withTiming(visible ? 1 : 0, fade)
        : withSpring(visible ? 1 : 0, springs.effectsDefault),
    )
  }, [visible, reduced, opacity])
  return useAnimatedStyle(() => ({ opacity: opacity.get() }))
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', justifyContent: 'center' },
  contained: { backgroundColor: color.primaryContainer },
  short: { fontFamily: 'RobotoFlexNarrow-Bold', lineHeight: 16, letterSpacing: 0.3 },
})
