import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { springs } from '@/design/motion'
import { measure } from '@/flight/store'

import { tabTransition, useTabTransition } from './transition'

/**
 * The `calendar` variant of Today ↔ Week: the calendar is shown through a window that starts as
 * today's column over the height of Today's class list, and widens both ways to the whole grid
 * while the hours unfold (`spatialDefault`); the calendar itself never moves, so the cells move
 * with it. Week → Today runs it backwards. Only the window's frame animates.
 */
export function RevealClip({ children }: { children: ReactNode }) {
  const t = useTabTransition()
  const outer = useRef<View>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const x = useSharedValue(0)
  const y = useSharedValue(0)
  const w = useSharedValue(0)
  const h = useSharedValue(0)
  const full = useSharedValue({ width: 0, height: 0 })

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setSize({ width, height })
    full.value = { width, height }
    if (!tabTransition.get()) {
      x.value = 0
      y.value = 0
      w.value = width
      h.value = height
    }
  }

  useEffect(() => {
    if (!t || t.variant !== 'calendar' || !t.weekReady || size.width === 0) return
    const toWeek = t.to === 'week'
    let cancelled = false
    void (async () => {
      const body = await measure(outer.current)
      const col = await measure(tabTransition.view(`week:col:${t.day}`))
      if (cancelled) return
      if (!body || !col) {
        tabTransition.end()
        return
      }
      const list = t.list ?? body
      const sx = col.x - body.x
      const sy = Math.max(0, list.y - body.y)
      const sw = col.width
      const sh = Math.max(48, Math.min(list.height, body.height - sy))
      const done = () => tabTransition.end()
      const go = (tx: number, ty: number, tw: number, th: number) => {
        x.value = withSpring(tx, springs.spatialDefault)
        y.value = withSpring(ty, springs.spatialDefault)
        w.value = withSpring(tw, springs.spatialDefault)
        h.value = withSpring(th, springs.spatialDefault, (fin) => {
          if (fin) scheduleOnRN(done)
        })
      }
      if (toWeek) {
        x.value = sx
        y.value = sy
        w.value = sw
        h.value = sh
        go(0, 0, body.width, body.height)
      } else {
        go(sx, sy, sw, sh)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [t, size.width, x, y, w, h])

  // Back to the whole calendar once the transition is over (Week is hidden by then if it left).
  useEffect(() => {
    if (t) return
    x.value = 0
    y.value = 0
    w.value = full.value.width
    h.value = full.value.height
  }, [t, x, y, w, h, full])

  const clip = useAnimatedStyle(() => ({
    left: x.value,
    top: y.value,
    width: w.value,
    height: h.value,
  }))
  const content = useAnimatedStyle(() => ({
    left: -x.value,
    top: -y.value,
    width: full.value.width,
    height: full.value.height,
  }))
  return (
    <View ref={outer} style={styles.outer} onLayout={onLayout} collapsable={false}>
      <Animated.View style={[styles.clip, clip]}>
        <Animated.View style={[styles.content, content]}>{children}</Animated.View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  outer: { flex: 1 },
  clip: { position: 'absolute', overflow: 'hidden' },
  content: { position: 'absolute' },
})
