import { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { springs } from '@/design/motion'
import type { Rect } from '@/flight/store'
import { color, type } from '@/theme'

import { tabTransition, useTabTransition, whenMeasured } from './transition'

export interface CellFlightLook {
  key: string
  title: string
  short: string
  cellFill: string
  cellInk: string
}

/** Looks of today's classes, registered by Week (fill, ink, code) for the flying copies. */
const looks = new Map<string, CellFlightLook>()
export function registerCellLook(look: CellFlightLook) {
  looks.set(look.key, look)
}

interface Flying {
  key: string
  from: Rect
  to: Rect
  look: CellFlightLook
}

/**
 * The `cells` variant of Today ↔ Week (prototype D's own): each of today's class rows flies to its
 * cell (row fill → the cell's subject colours, `effectsSlow`; corners 16 → 9; the row's title
 * cross-fading into the cell's code), and back. Rows without a cell on screen just fade.
 */
export function CellFlights() {
  const t = useTabTransition()
  const [flying, setFlying] = useState<Flying[]>([])
  const p = useSharedValue(0)
  const finish = () => {
    setFlying([])
    tabTransition.end()
  }

  const ran = useRef(0)
  useEffect(() => {
    if (!t || t.variant !== 'cells' || ran.current === t.id) return
    ran.current = t.id
    let cancelled = false
    const toWeek = t.to === 'week'
    void (async () => {
      const out: Flying[] = []
      for (const [key, row] of t.rows) {
        const cell = await whenMeasured(() => tabTransition.view(`week:cell:${key}`), 200)
        const look = looks.get(key)
        if (!cell || !look) continue
        out.push(toWeek ? { key, from: row, to: cell, look } : { key, from: cell, to: row, look })
      }
      if (cancelled) return
      if (out.length === 0) {
        tabTransition.end()
        return
      }
      setFlying(out)
      p.set(0)
      p.set(
        withSpring(1, springs.spatialDefault, (done) => {
          if (done) scheduleOnRN(finish)
        }),
      )
    })()
    return () => {
      cancelled = true
    }
  }, [t, p])

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {flying.map((f) => (
        <FlyingCell key={f.key} f={f} p={p} toWeek={t?.to === 'week'} />
      ))}
    </View>
  )
}

function FlyingCell({ f, p, toWeek }: { f: Flying; p: SharedValue<number>; toWeek: boolean }) {
  const rowFill = color.surfaceContainer
  const style = useAnimatedStyle(() => {
    const k = toWeek ? p.get() : 1 - p.get()
    return {
      left: f.from.x + (f.to.x - f.from.x) * p.get(),
      top: f.from.y + (f.to.y - f.from.y) * p.get(),
      width: f.from.width + (f.to.width - f.from.width) * p.get(),
      height: f.from.height + (f.to.height - f.from.height) * p.get(),
      borderRadius: 16 - 7 * k,
      backgroundColor: interpolateColor(k, [0, 1], [rowFill, f.look.cellFill]),
    }
  })
  const title = useAnimatedStyle(() => ({ opacity: toWeek ? 1 - p.get() * 2 : p.get() * 2 - 1 }))
  const code = useAnimatedStyle(() => ({ opacity: toWeek ? p.get() * 2 - 1 : 1 - p.get() * 2 }))
  return (
    <Animated.View style={[styles.cell, style]}>
      <Animated.View style={[styles.layer, title]}>
        <Text numberOfLines={1} style={[type.bodyL, { color: color.onSurface }]}>
          {f.look.title}
        </Text>
      </Animated.View>
      <Animated.View style={[styles.layer, code]}>
        <Text numberOfLines={1} style={[styles.code, { color: f.look.cellInk }]}>
          {f.look.short}
        </Text>
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  cell: { position: 'absolute', overflow: 'hidden' },
  layer: { ...StyleSheet.absoluteFill, padding: 6 },
  code: { fontFamily: 'RobotoFlexNarrow-Bold', fontSize: 14, lineHeight: 18 },
})
