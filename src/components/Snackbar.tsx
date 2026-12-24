import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useFocusEffect } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { fade, springs } from '@/design/motion'
import { color, radius, type } from '@/theme'

interface Snack {
  id: number
  text: string
  action?: { label: string; onPress: () => void }
}

type Show = (text: string, action?: Snack['action']) => void
const Ctx = createContext<{
  show: Show
  setOffset: (dp: number) => void
  setLive: (dp: number) => void
} | null>(null)

/** How far a FAB moves up: the snackbar's height while it shows. */
const Raise = createContext(0)
export const useRaise = () => useContext(Raise)

const Live = createContext(0)
/** The live bar's height while it shows: the screens end above it (the two `_layout.tsx`). */
export const useLiveBarHeight = () => useContext(Live)

/** `useSnackbar()(text, action?)`: a short confirmation with at most one action (Undo). */
export function useSnackbar(): Show {
  const ctx = useContext(Ctx)
  return ctx?.show ?? (() => undefined)
}

/** The live bar's height while it shows: snackbars sit above it (stacking: nav bar, live bar, snackbar). */
export function useLiveBarOffset(dp: number) {
  const setLive = useContext(Ctx)?.setLive
  useEffect(() => {
    setLive?.(dp)
    return () => setLive?.(0)
  }, [setLive, dp])
}

/**
 * Where snackbars sit above the bottom of the window (the nav bar's height on a tab, 0 on a pushed
 * screen). The innermost screen sets it while it is focused.
 */
export function useSnackbarOffset(dp: number) {
  const ctx = useContext(Ctx)
  const setOffset = ctx?.setOffset
  // While its screen is shown: a pushed screen on top (Profile) puts the snackbar back down.
  useFocusEffect(
    useCallback(() => {
      setOffset?.(dp)
      return () => setOffset?.(0)
    }, [setOffset, dp]),
  )
}

/**
 * The snackbar host (the web's `Snackbar`): the inverse surface, one line and one action, 4 s
 * (10 s with an action), swiped sideways to dismiss; a new one replaces the old. Announced
 * politely. Above the nav bar and the live bar.
 */
export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<Snack | null>(null)
  const [offset, setOffset] = useState(0)
  const [live, setLive] = useState(0)
  const [height, setHeight] = useState(0)
  const insets = useSafeAreaInsets()
  const next = useRef(1)
  const show = useCallback<Show>((text, action) => {
    setSnack({ id: next.current++, text, action })
  }, [])
  return (
    <Ctx.Provider value={{ show, setOffset, setLive }}>
      <Live.Provider value={live}>
        <Raise.Provider value={snack ? height + 12 : 0}>{children}</Raise.Provider>
      </Live.Provider>
      <View
        pointerEvents="box-none"
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        style={[styles.host, { bottom: offset + live + insets.bottom + 12 }]}
      >
        {snack ? <Bar key={snack.id} snack={snack} onGone={() => setSnack(null)} /> : null}
      </View>
    </Ctx.Provider>
  )
}

function Bar({ snack, onGone }: { snack: Snack; onGone: () => void }) {
  const reduced = useReducedMotion()
  const shown = useSharedValue(0)
  const x = useSharedValue(0)
  const width = useSharedValue(360)
  // The host's callback, read when it's time to go (its identity may change meanwhile).
  const gone = useRef(onGone)
  useEffect(() => {
    gone.current = onGone
  }, [onGone])
  const leave = useCallback(() => {
    const done = () => gone.current()
    shown.set(
      withTiming(0, fade, (finished) => {
        if (finished) scheduleOnRN(done)
      }),
    )
  }, [shown])
  useEffect(() => {
    shown.set(reduced ? withTiming(1, fade) : withSpring(1, springs.effectsDefault))
  }, [reduced, shown])
  const lasts = snack.action ? 10_000 : 4_000
  useEffect(() => {
    const timer = setTimeout(leave, lasts)
    return () => clearTimeout(timer)
  }, [lasts, leave])
  const swipe = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .onUpdate((e) => {
      x.set(e.translationX)
    })
    .onEnd((e) => {
      if (Math.abs(x.get()) > width.get() * 0.4 || Math.abs(e.velocityX) > 800) {
        x.set(
          withSpring(
            Math.sign(x.get() || e.velocityX) * width.get() * 1.2,
            { ...springs.spatialDefault, velocity: e.velocityX },
            (done) => {
              if (done) scheduleOnRN(onGone)
            },
          ),
        )
      } else x.set(withSpring(0, springs.spatialDefault))
    })
  const style = useAnimatedStyle(() => ({
    opacity: shown.get() * (1 - Math.min(1, Math.abs(x.get()) / width.get())),
    transform: [{ translateY: (1 - shown.get()) * 16 }, { translateX: x.get() }],
  }))
  return (
    <GestureDetector gesture={swipe}>
      <Animated.View
        style={[styles.bar, style]}
        onLayout={(e) => width.set(e.nativeEvent.layout.width)}
        accessibilityLiveRegion="polite"
      >
        <Text style={[type.bodyM, styles.text]}>{snack.text}</Text>
        {snack.action ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              snack.action?.onPress()
              leave()
            }}
            style={styles.action}
          >
            <Text style={[type.labelL, styles.actionText]}>{snack.action.label}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
  bar: {
    width: '100%',
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 4,
    borderRadius: radius.xs,
    backgroundColor: color.inverseSurface,
  },
  text: { flex: 1, color: color.inverseOnSurface, paddingVertical: 10 },
  action: { minHeight: 40, paddingHorizontal: 12, justifyContent: 'center' },
  actionText: { color: color.inversePrimary },
})
