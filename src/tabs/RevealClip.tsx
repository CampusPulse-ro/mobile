import { useEffect, useRef, type ReactNode } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { springs } from '@/design/motion'
import { color } from '@/theme'

import { tabTransition, useTabTransition, whenMeasured } from './transition'

/**
 * Today ↔ Week: the calendar is shown through a window that starts as
 * today's column over the height of Today's class list, and widens both ways to the whole grid
 * while the hours unfold (`spatialDefault`); the calendar itself never moves, so the cells move
 * with it. Week → Today runs it backwards. Only the window's frame animates.
 */
export function RevealClip({ children, height }: { children: ReactNode; height?: number }) {
  const t = useTabTransition()
  const outer = useRef<View>(null)
  const x = useSharedValue(0)
  const y = useSharedValue(0)
  const w = useSharedValue(0)
  const h = useSharedValue(0)
  const full = useSharedValue({ width: 0, height: 0 })
  // The same for this side: a shared value read right after it was set still has the old one here.
  const size = useRef({ width: 0, height: 0 })

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    size.current = { width, height }
    full.set({ width, height })
    if (!tabTransition.get()) {
      x.set(0)
      y.set(0)
      w.set(width)
      h.set(height)
    }
  }

  // Runs once per transition: the column and this view are measured when laid out (a first
  // visit mounts Week now); if they aren't in time, the transition ends and Week just shows.
  const ran = useRef(0)
  useEffect(() => {
    if (!t || ran.current === t.id) return
    if (t.to !== 'week' && t.from !== 'week') return
    ran.current = t.id
    const toWeek = t.to === 'week'
    const id = t.id
    void (async () => {
      const body = await whenMeasured(() => outer.current)
      const col = await whenMeasured(() => tabTransition.view(`week:col:${t.day}`))
      if (tabTransition.get()?.id !== id) return
      if (!body || !col) {
        tabTransition.end()
        return
      }
      const list = t.list ?? body
      const sx = col.x - body.x
      const sy = Math.max(0, list.y - body.y)
      const sw = col.width
      const sh = Math.max(48, Math.min(list.height, body.height - sy))
      const done = () => {
        if (tabTransition.get()?.id === id) tabTransition.end()
      }
      const go = (tx: number, ty: number, tw: number, th: number) => {
        x.set(withSpring(tx, springs.spatialDefault))
        y.set(withSpring(ty, springs.spatialDefault))
        w.set(withSpring(tw, springs.spatialDefault))
        h.set(
          withSpring(th, springs.spatialDefault, (fin) => {
            if (fin) scheduleOnRN(done)
          }),
        )
      }
      if (toWeek) {
        x.set(sx)
        y.set(sy)
        w.set(sw)
        h.set(sh)
        go(0, 0, body.width, body.height)
      } else {
        go(sx, sy, sw, sh)
      }
    })()
  }, [t, x, y, w, h])

  // Back to the whole calendar once the transition is over (Week is hidden by then if it left).
  useEffect(() => {
    if (t) return
    x.set(0)
    y.set(0)
    w.set(size.current.width)
    h.set(size.current.height)
  }, [t, x, y, w, h])

  const clip = useAnimatedStyle(() => ({
    left: x.get(),
    top: y.get(),
    width: w.get(),
    height: h.get(),
  }))
  const content = useAnimatedStyle(() => ({
    left: -x.get(),
    top: -y.get(),
    width: full.get().width,
    height: full.get().height,
  }))
  return (
    <View
      ref={outer}
      style={[styles.outer, height != null ? { flex: undefined, height } : null]}
      onLayout={onLayout}
      collapsable={false}
    >
      <Animated.View style={[styles.clip, clip]}>
        <Animated.View style={[styles.content, content]}>{children}</Animated.View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  outer: { flex: 1 },
  // Opaque: Week is see-through during the transition, and Today fades out under the window.
  clip: { position: 'absolute', overflow: 'hidden', backgroundColor: color.surface },
  content: { position: 'absolute' },
})
