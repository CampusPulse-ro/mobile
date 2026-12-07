import { useEffect, useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { fade, springs } from '@/design/motion'

import { flights, useFlight } from './store'

/** Share of the growth at which the destination is pushed beneath the flight. */
const HAND_OVER = 0.6
/** Share of the growth after which the surface may fade to reveal the landed screen. */
const SETTLED = 0.97

/**
 * Draws the flight above the navigator (it is rendered after the root Stack, filling the window,
 * never taking touches): a surface that grows from the tapped row to the screen (`spatialDefault`)
 * while its fill settles to the screen's surface (`effectsSlow`) and the row's copy fades out. At
 * 60 % the screen is pushed beneath it with no animation; once that screen has laid out and the
 * growth has settled, the surface fades (`effectsDefault`) and the screen is on its own. A close
 * runs it backwards into the row's current place. Under "Remove animations" there is no flight.
 */
export function FlightHost() {
  const flight = useFlight()
  const reduced = useReducedMotion()
  const [size, setSize] = useState({ width: 0, height: 0 })
  /** The id of the flight whose growth has settled (JS side). */
  const [settledId, setSettledId] = useState(0)

  const p = useSharedValue(0)
  const fill = useSharedValue(0)
  const opacity = useSharedValue(0)
  const handedOver = useSharedValue(true)
  /** The opening flight's id, until its growth is nearly done (then 0). */
  const flightId = useSharedValue(0)
  const x0 = useSharedValue(0)
  const y0 = useSharedValue(0)
  const w0 = useSharedValue(0)
  const h0 = useSharedValue(0)
  const x1 = useSharedValue(0)
  const y1 = useSharedValue(0)
  const w1 = useSharedValue(0)
  const h1 = useSharedValue(0)
  const r0 = useSharedValue(0)
  const r1 = useSharedValue(0)

  const id = flight?.id ?? 0
  const phase = flight?.phase
  const landed = flight?.landed ?? false

  // A new flight (open or close): set the ends and run it.
  useEffect(() => {
    if (!flight || flight.phase === 'open') return
    const o = flight.origin.rect
    const to = flight.to ?? { x: 0, y: 0, ...size }
    x0.value = o.x
    y0.value = o.y
    w0.value = o.width
    h0.value = o.height
    r0.value = flight.origin.radius
    x1.value = to.x
    y1.value = to.y
    w1.value = to.width
    h1.value = to.height
    r1.value = flight.toRadius
    if (reduced) {
      // No flight: hand over at once; the screen fades in on its own.
      flight.onHandOver?.()
      if (flight.phase === 'opening') flights.opened()
      else flights.clear()
      return
    }
    if (flight.phase === 'opening') {
      handedOver.value = false
      opacity.value = 1
      p.value = 0
      fill.value = 0
      flightId.value = flight.id
      p.value = withSpring(1, springs.spatialDefault)
      fill.value = withSpring(1, springs.effectsSlow)
    } else {
      // Closing: cover the screen first, then pop beneath on the next frame and shrink home.
      p.value = 1
      fill.value = 1
      opacity.value = 1
      handedOver.value = true
      const pop = flight.onHandOver
      const home = flight.landed
      // Two frames with the cover drawn before the pop, so the previous screen never shows bare.
      const afterTwoFrames = (run: () => void) =>
        requestAnimationFrame(() => requestAnimationFrame(run))
      afterTwoFrames(() => {
        pop?.()
        if (home) {
          p.value = withSpring(0, springs.spatialDefault, (done) => {
            if (done) scheduleOnRN(flights.clear)
          })
          fill.value = withSpring(0, springs.effectsSlow)
        } else {
          opacity.value = withSpring(0, springs.effectsDefault, (done) => {
            if (done) scheduleOnRN(flights.clear)
          })
        }
      })
    }
    // The flight object changes when it lands; only a new id restarts the animation.
  }, [id])

  // Hand over at 60 % of the growth.
  const handOver = () => flights.get()?.onHandOver?.()
  useAnimatedReaction(
    () => p.value,
    (value) => {
      if (!handedOver.value && value >= HAND_OVER) {
        handedOver.value = true
        scheduleOnRN(handOver)
      }
      // Nearly there (the spring's long tail isn't worth waiting for): ready to reveal.
      if (flightId.value !== 0 && value >= SETTLED) {
        scheduleOnRN(setSettledId, flightId.value)
        flightId.value = 0
      }
    },
  )

  // Landed and settled: fade the surface and reveal the screen.
  useEffect(() => {
    if (phase !== 'opening' || !landed || settledId !== id) return
    opacity.value = withSpring(0, springs.effectsDefault, (done) => {
      if (done) scheduleOnRN(flights.opened)
    })
  }, [phase, landed, settledId, id, opacity])

  const fromFill = flight?.origin.fill ?? 'transparent'
  const toFill = flight?.toFill ?? 'transparent'
  const surface = useAnimatedStyle(() => ({
    left: x0.value + (x1.value - x0.value) * p.value,
    top: y0.value + (y1.value - y0.value) * p.value,
    width: w0.value + (w1.value - w0.value) * p.value,
    height: h0.value + (h1.value - h0.value) * p.value,
    borderRadius: Math.max(0, r0.value + (r1.value - r0.value) * p.value),
    backgroundColor: interpolateColor(fill.value, [0, 1], [fromFill, toFill]),
    opacity: opacity.value,
  }))
  const copy = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 0.35], [1, 0], 'clamp'),
    width: w0.value,
    height: h0.value,
  }))

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setSize({ width, height })
  }

  const visible = flight != null && flight.phase !== 'open' && !reduced
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={onLayout}>
      {visible ? (
        <Animated.View style={[styles.surface, surface]}>
          <Animated.View style={copy}>{flight.origin.content}</Animated.View>
        </Animated.View>
      ) : null}
    </View>
  )
}

/** Fade the screen's body in once the flight has handed over (70 ms after, as the web's). */
export function useLandingFade() {
  const reduced = useReducedMotion()
  const opacity = useSharedValue(0)
  useEffect(() => {
    opacity.value = reduced
      ? withTiming(1, fade)
      : withDelay(70, withSpring(1, springs.effectsDefault))
  }, [opacity, reduced])
  return useAnimatedStyle(() => ({ opacity: opacity.value }))
}

const styles = StyleSheet.create({
  surface: { position: 'absolute', overflow: 'hidden' },
})
