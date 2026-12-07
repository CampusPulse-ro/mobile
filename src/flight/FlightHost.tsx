import { useEffect, useRef, useState } from 'react'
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
/** A closing flight goes home after this long even if the screen never reported it was gone. */
const AWAY_FALLBACK = 500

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

  // A new flight (open or close): set the ends and run it, once per flight (the flight object
  // changes again when it lands; that must not restart it).
  const started = useRef(0)
  const awayFallback = useRef<ReturnType<typeof setTimeout>>(undefined)
  const backSubscription = useRef<() => void>(undefined)
  const goneHome = useRef(0)
  useEffect(() => {
    if (!flight || flight.phase === 'open' || started.current === flight.id) return
    started.current = flight.id
    const o = flight.origin.rect
    const to = flight.to ?? { x: 0, y: 0, ...size }
    x0.set(o.x)
    y0.set(o.y)
    w0.set(o.width)
    h0.set(o.height)
    r0.set(flight.origin.radius)
    x1.set(to.x)
    y1.set(to.y)
    w1.set(to.width)
    h1.set(to.height)
    r1.set(flight.toRadius)
    if (reduced) {
      // No flight: hand over at once; the screen fades in on its own.
      flight.onHandOver?.()
      if (flight.phase === 'opening') flights.opened()
      else flights.clear()
      return
    }
    if (flight.phase === 'opening') {
      handedOver.set(false)
      opacity.set(1)
      p.set(0)
      fill.set(0)
      flightId.set(flight.id)
      p.set(withSpring(1, springs.spatialDefault))
      fill.set(withSpring(1, springs.effectsSlow))
    } else {
      // Closing: cover the screen, pop it beneath once the cover has been drawn (two frames), and
      // go home once it is gone (the effect below).
      p.set(1)
      fill.set(1)
      opacity.set(1)
      handedOver.set(true)
      const pop = flight.onHandOver
      const whenBack = flight.origin.whenBack
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          backSubscription.current = whenBack?.(flights.away)
          pop?.()
          awayFallback.current = setTimeout(flights.away, AWAY_FALLBACK)
        }),
      )
    }
  }, [
    flight,
    size,
    reduced,
    x0,
    y0,
    w0,
    h0,
    r0,
    x1,
    y1,
    w1,
    h1,
    r1,
    p,
    fill,
    opacity,
    handedOver,
    flightId,
  ])

  // Closing, and the screen is gone (the origin's screen appeared again: `whenBack`): one more
  // frame, then shrink into the row or fade where there is none. Starting at the pop showed the
  // screen around the shrinking surface for a few frames on a slow phone (the pop takes a render
  // and a native transaction).
  const away = flight?.away ?? false
  useEffect(() => {
    if (phase !== 'closing' || !away || goneHome.current === id) return
    goneHome.current = id
    clearTimeout(awayFallback.current)
    backSubscription.current?.()
    backSubscription.current = undefined
    requestAnimationFrame(() => {
      if (landed) {
        p.set(
          withSpring(0, springs.spatialDefault, (done) => {
            if (done) scheduleOnRN(flights.clear)
          }),
        )
        fill.set(withSpring(0, springs.effectsSlow))
      } else {
        opacity.set(
          withSpring(0, springs.effectsDefault, (done) => {
            if (done) scheduleOnRN(flights.clear)
          }),
        )
      }
    })
  }, [phase, away, id, landed, p, fill, opacity])

  // Hand over at 60 % of the growth.
  const handOver = () => flights.get()?.onHandOver?.()
  useAnimatedReaction(
    () => p.get(),
    (value) => {
      if (!handedOver.get() && value >= HAND_OVER) {
        handedOver.set(true)
        scheduleOnRN(handOver)
      }
      // Nearly there (the spring's long tail isn't worth waiting for): ready to reveal.
      if (flightId.get() !== 0 && value >= SETTLED) {
        scheduleOnRN(setSettledId, flightId.get())
        flightId.set(0)
      }
    },
  )

  // Landed and settled: fade the surface and reveal the screen.
  useEffect(() => {
    if (phase !== 'opening' || !landed || settledId !== id) return
    opacity.set(
      withSpring(0, springs.effectsDefault, (done) => {
        if (done) scheduleOnRN(flights.opened)
      }),
    )
  }, [phase, landed, settledId, id, opacity])

  const fromFill = flight?.origin.fill ?? 'transparent'
  const toFill = flight?.toFill ?? 'transparent'
  const surface = useAnimatedStyle(() => ({
    left: x0.get() + (x1.get() - x0.get()) * p.get(),
    top: y0.get() + (y1.get() - y0.get()) * p.get(),
    width: w0.get() + (w1.get() - w0.get()) * p.get(),
    height: h0.get() + (h1.get() - h0.get()) * p.get(),
    borderRadius: Math.max(0, r0.get() + (r1.get() - r0.get()) * p.get()),
    backgroundColor: interpolateColor(fill.get(), [0, 1], [fromFill, toFill]),
    opacity: opacity.get(),
  }))
  const copy = useAnimatedStyle(() => ({
    opacity: interpolate(p.get(), [0, 0.35], [1, 0], 'clamp'),
    width: w0.get(),
    height: h0.get(),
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
    opacity.set(
      reduced ? withTiming(1, fade) : withDelay(70, withSpring(1, springs.effectsDefault)),
    )
  }, [opacity, reduced])
  return useAnimatedStyle(() => ({ opacity: opacity.get() }))
}

const styles = StyleSheet.create({
  surface: { position: 'absolute', overflow: 'hidden' },
})
