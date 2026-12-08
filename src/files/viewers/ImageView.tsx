import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withSpring,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { springs } from '@/design/motion'
import { color } from '@/theme'

const MAX = 5
const DOUBLE = 2.5

/**
 * An image (`mobile-d/04` §4.2, the Photos idiom): fitted, pinch about the fingers, double-tap
 * 2.5× where tapped (again to fit), pan while zoomed with a fling, a single tap hides the bar,
 * and a swipe down at fit size closes it. TalkBack names it and offers Zoom in and Zoom out.
 */
export function ImageView({
  uri,
  name,
  onTap,
  onClose,
  onFailed,
}: {
  uri: string
  name: string
  onTap: () => void
  onClose: () => void
  onFailed: () => void
}) {
  const { t } = useTranslation()
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  // The canvas and the fitted image, for the worklets.
  const boxW = useSharedValue(0)
  const boxH = useSharedValue(0)
  const fitW = useSharedValue(0)
  const fitH = useSharedValue(0)
  const scale = useSharedValue(1)
  const x = useSharedValue(0)
  const y = useSharedValue(0)
  const drop = useSharedValue(0)
  const start = useSharedValue({ scale: 1, x: 0, y: 0, fx: 0, fy: 0 })

  const [box, setBox] = useState({ width: 0, height: 0 })
  useEffect(() => {
    boxW.set(box.width)
    boxH.set(box.height)
    if (!natural || !box.width) {
      fitW.set(box.width)
      fitH.set(box.height)
      return
    }
    const k = Math.min(box.width / natural.width, box.height / natural.height)
    fitW.set(natural.width * k)
    fitH.set(natural.height * k)
  }, [box, natural, boxW, boxH, fitW, fitH])

  const limit = (value: number, s: number, fit: number, outer: number) => {
    'worklet'
    const max = Math.max(0, (fit * s - outer) / 2)
    return Math.min(max, Math.max(-max, value))
  }
  const settle = (s: number) => {
    'worklet'
    const to = Math.min(MAX, Math.max(1, s))
    scale.set(withSpring(to, springs.spatialFast))
    x.set(withSpring(limit(x.get(), to, fitW.get(), boxW.get()), springs.spatialFast))
    y.set(withSpring(limit(y.get(), to, fitH.get(), boxH.get()), springs.spatialFast))
  }
  /** Zoom to `to`, keeping the point at `fx`, `fy` (from the centre) where it is. */
  const zoomAt = (to: number, fx: number, fy: number) => {
    'worklet'
    const k = to / scale.get()
    const nx = limit(fx - (fx - x.get()) * k, to, fitW.get(), boxW.get())
    const ny = limit(fy - (fy - y.get()) * k, to, fitH.get(), boxH.get())
    scale.set(withSpring(to, springs.spatialFast))
    x.set(withSpring(nx, springs.spatialFast))
    y.set(withSpring(ny, springs.spatialFast))
  }

  const pinch = Gesture.Pinch()
    .onStart((e) => {
      start.set({
        scale: scale.get(),
        x: x.get(),
        y: y.get(),
        fx: e.focalX - boxW.get() / 2,
        fy: e.focalY - boxH.get() / 2,
      })
    })
    .onUpdate((e) => {
      const from = start.get()
      const s = Math.min(MAX * 1.2, Math.max(0.8, from.scale * e.scale))
      const k = s / from.scale
      scale.set(s)
      x.set(from.fx - (from.fx - from.x) * k)
      y.set(from.fy - (from.fy - from.y) * k)
    })
    .onEnd(() => settle(scale.get()))

  const pan = Gesture.Pan()
    .averageTouches(true)
    .onStart(() => {
      start.set({ ...start.get(), x: x.get(), y: y.get() })
    })
    .onUpdate((e) => {
      if (scale.get() > 1.01) {
        const from = start.get()
        x.set(limit(from.x + e.translationX, scale.get(), fitW.get(), boxW.get()))
        y.set(limit(from.y + e.translationY, scale.get(), fitH.get(), boxH.get()))
      } else drop.set(Math.max(0, e.translationY))
    })
    .onEnd((e) => {
      if (scale.get() > 1.01) {
        const mx = Math.max(0, (fitW.get() * scale.get() - boxW.get()) / 2)
        const my = Math.max(0, (fitH.get() * scale.get() - boxH.get()) / 2)
        x.set(withDecay({ velocity: e.velocityX, clamp: [-mx, mx] }))
        y.set(withDecay({ velocity: e.velocityY, clamp: [-my, my] }))
        return
      }
      if (drop.get() > 120 || e.velocityY > 900) scheduleOnRN(onClose)
      else drop.set(withSpring(0, springs.spatialFast))
    })

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd((e) => {
      if (scale.get() > 1.01) zoomAt(1, 0, 0)
      else zoomAt(DOUBLE, e.x - boxW.get() / 2, e.y - boxH.get() / 2)
    })
  const singleTap = Gesture.Tap().onEnd(() => scheduleOnRN(onTap))

  const gesture = Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap))

  const image = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { translateY: y.get() + drop.get() },
      { scale: scale.get() * (1 - Math.min(0.3, drop.get() / 1500)) },
    ],
  }))
  const canvas = useAnimatedStyle(() => ({ opacity: 1 - Math.min(0.7, drop.get() / 500) }))

  return (
    <View style={styles.screen}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.canvas, canvas]} />
      <GestureDetector gesture={gesture}>
        <View
          style={styles.fill}
          onLayout={(e) => setBox(e.nativeEvent.layout)}
          accessible
          accessibilityRole="image"
          accessibilityLabel={name}
          accessibilityActions={[
            { name: 'zoomIn', label: t('file.zoomIn') },
            { name: 'zoomOut', label: t('file.zoomOut') },
          ]}
          onAccessibilityAction={(e) => {
            const s = scale.get()
            if (e.nativeEvent.actionName === 'zoomIn') zoomAt(Math.min(MAX, s * 2), 0, 0)
            else zoomAt(Math.max(1, s / 2), 0, 0)
          }}
        >
          <Animated.View style={[styles.fill, image]}>
            <Image
              source={{ uri }}
              style={styles.fill}
              contentFit="contain"
              onLoad={(e) => setNatural({ width: e.source.width, height: e.source.height })}
              onError={onFailed}
              accessible={false}
            />
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  canvas: { backgroundColor: color.surfaceContainerLowest },
  fill: { flex: 1 },
})
