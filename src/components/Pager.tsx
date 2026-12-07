import { useEffect, useState, type ReactNode } from 'react'
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { fade, springs } from '@/design/motion'

/** D's `dragElastic`: how far past a hard bound the content follows the finger. */
const ELASTIC = 0.18
/** A release commits past this share of the width, or faster than `FLING` dp/s. */
const COMMIT = 0.3
const FLING = 600

/**
 * Pages that follow the finger (days on Today, weeks on Week): the neighbours are drawn either
 * side, the content moves 1:1 with the finger, and a release commits past 30 % of the width or
 * faster than 600 dp/s, settling with the finger's velocity (`spatialDefault`); otherwise it
 * springs back. At `min`/`max` it rubber-bands and never commits.
 *
 * Pages sit at their own index × width inside a strip that moves, so committing never resets a
 * transform: the strip is already where the new index puts it (no frame of old content).
 *
 * Horizontal drags start inside the content only (`activeOffsetX`), so the screen edges stay
 * Android's Back gesture, and vertical scrolling wins when the finger moves up or down first.
 */
export function Pager({
  index,
  onIndexChange,
  renderPage,
  min = -Infinity,
  max = Infinity,
  style,
  accessibilityLabels,
  autoHeight = false,
}: {
  /** The page shown: any integer (an offset from today, from this week…). */
  index: number
  onIndexChange: (index: number) => void
  renderPage: (index: number) => ReactNode
  min?: number
  max?: number
  style?: StyleProp<ViewStyle>
  /** TalkBack actions in place of the swipe: "Next day", "Previous day". */
  accessibilityLabels?: { next: string; previous: string }
  /**
   * Inside a vertical scroll view: the pager takes the shown page's own height (a neighbour that's
   * taller is cut off while it slides in).
   */
  autoHeight?: boolean
}) {
  const reduced = useReducedMotion()
  const [width, setWidth] = useState(0)
  const [heights, setHeights] = useState<Record<number, number>>({})
  const w = useSharedValue(0)
  /** Where the strip is, in pages (a fraction while dragging or settling). */
  const position = useSharedValue(index)
  const start = useSharedValue(index)
  /** Where the strip is going: set by a release, or by an index from outside. */
  const target = useSharedValue(index)

  // An index set from outside (‹ ›, "Back to today") animates there; one a release committed is
  // already on its way, with the finger's velocity.
  useEffect(() => {
    if (target.get() === index) return
    target.set(index)
    position.set(reduced ? withTiming(index, fade) : withSpring(index, springs.spatialDefault))
  }, [index, position, reduced, target])

  const commit = (next: number) => {
    if (next !== index) onIndexChange(next)
  }

  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-10, 10])
    .onBegin(() => {
      start.set(position.get())
    })
    .onUpdate((e) => {
      if (w.get() === 0) return
      let next = start.get() - e.translationX / w.get()
      if (next < min) next = min - (min - next) * ELASTIC
      if (next > max) next = max + (next - max) * ELASTIC
      position.set(next)
    })
    .onEnd((e) => {
      if (w.get() === 0) return
      const from = Math.round(start.get())
      const moved = position.get() - from
      const fling = -e.velocityX
      let to = from
      if (moved > COMMIT || fling > FLING) to = from + 1
      else if (moved < -COMMIT || fling < -FLING) to = from - 1
      to = Math.min(max, Math.max(min, to))
      target.set(to)
      // The spring continues at the finger's speed, in pages per second.
      position.set(
        withSpring(to, {
          ...springs.spatialDefault,
          velocity: -e.velocityX / w.get(),
        }),
      )
      if (to !== from) scheduleOnRN(commit, to)
    })

  const strip = useAnimatedStyle(() => ({
    transform: [{ translateX: -position.get() * w.get() }],
  }))

  const onLayout = (e: LayoutChangeEvent) => {
    const next = e.nativeEvent.layout.width
    w.set(next)
    setWidth(next)
  }

  const pages = [index - 1, index, index + 1].filter((i) => i >= min && i <= max)

  return (
    <GestureDetector gesture={pan}>
      <View
        style={[
          styles.clip,
          autoHeight ? { flex: undefined, height: heights[index] ?? 1 } : null,
          style,
        ]}
        onLayout={onLayout}
        accessibilityActions={
          accessibilityLabels
            ? [
                { name: 'next', label: accessibilityLabels.next },
                { name: 'previous', label: accessibilityLabels.previous },
              ]
            : undefined
        }
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'next' && index < max) onIndexChange(index + 1)
          if (e.nativeEvent.actionName === 'previous' && index > min) onIndexChange(index - 1)
        }}
      >
        <Animated.View style={[styles.strip, strip]}>
          {width > 0
            ? pages.map((i) => (
                <View
                  key={i}
                  style={[autoHeight ? styles.pageAuto : styles.page, { left: i * width, width }]}
                  onLayout={
                    autoHeight
                      ? (e) => {
                          const h = e.nativeEvent.layout.height
                          setHeights((all) => (all[i] === h ? all : { ...all, [i]: h }))
                        }
                      : undefined
                  }
                  importantForAccessibility={i === index ? 'auto' : 'no-hide-descendants'}
                  accessibilityElementsHidden={i !== index}
                >
                  {renderPage(i)}
                </View>
              ))
            : null}
        </Animated.View>
      </View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden', flex: 1 },
  strip: { flex: 1 },
  page: { position: 'absolute', top: 0, bottom: 0 },
  pageAuto: { position: 'absolute', top: 0 },
})
