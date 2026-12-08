import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  Dimensions,
  Keyboard,
  Modal,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type ScrollViewProps,
} from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller'
import Animated, {
  interpolate,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { haptic } from '@/design/haptics'
import { fade, springs } from '@/design/motion'
import { color, radius } from '@/theme'

/** Past this share of its height, or faster than `FLING` dp/s downwards, a release closes it. */
const DISMISS = 0.25
const FLING = 800

interface SheetContext {
  scrollY: SharedValue<number>
  native: ReturnType<typeof Gesture.Native>
  /** Where the sheet is, relative to its resting place (dp down). */
  offset: SharedValue<number>
}
const Ctx = createContext<SheetContext | null>(null)

/**
 * D's bottom sheet, ours: an RN `Modal` window (so TalkBack stays inside and Back closes it) with
 * a drag handle; the handle and the body drag together, a list inside hands the drag over when it
 * is scrolled to its top, and a release past 25 % of its height or faster than 800 dp/s closes it
 * (`spatialDefault` with the finger's velocity). `tall` gives two detents (about half, and full
 * under the status bar). The scrim follows the sheet. The keyboard lifts it, so the focused field
 * stays above the keyboard.
 */
export function Sheet({
  open,
  onClose,
  tall = false,
  children,
  closeLabel,
}: {
  open: boolean
  onClose: () => void
  tall?: boolean
  children: ReactNode
  /** TalkBack's "Close" action. */
  closeLabel: string
}) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  if (!mounted) return null
  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={styles.fill}>
        <SheetBody
          open={open}
          onClose={onClose}
          onClosed={() => setMounted(false)}
          tall={tall}
          closeLabel={closeLabel}
        >
          {children}
        </SheetBody>
      </GestureHandlerRootView>
    </Modal>
  )
}

function SheetBody({
  open,
  onClose,
  onClosed,
  tall,
  closeLabel,
  children,
}: {
  open: boolean
  onClose: () => void
  onClosed: () => void
  tall: boolean
  closeLabel: string
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const keyboard = useReanimatedKeyboardAnimation()
  /** The sheet's height as laid out. */
  const height = useSharedValue(0)
  /** dp below its resting place: `height` = closed, 0 = open (full detent for tall sheets). */
  const offset = useSharedValue(window.height)
  const start = useSharedValue(0)
  const scrollY = useSharedValue(0)
  const halfDetent = useSharedValue(0)
  const native = Gesture.Native()

  const settle = (to: number, velocity = 0) => {
    'worklet'
    offset.set(
      reduced ? withTiming(to, fade) : withSpring(to, { ...springs.spatialDefault, velocity }),
    )
  }

  useEffect(() => {
    if (!open) {
      const end = () => onClosed()
      offset.set(
        reduced
          ? withTiming(height.get() || window.height, fade, (done) => {
              if (done) scheduleOnRN(end)
            })
          : withSpring(height.get() || window.height, springs.spatialDefault, (done) => {
              if (done) scheduleOnRN(end)
            }),
      )
    }
  }, [open, reduced, height, offset, window.height, onClosed])

  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height
    const first = height.get() === 0
    height.set(h)
    halfDetent.set(tall ? Math.max(0, h - window.height * 0.5) : 0)
    if (first && open) {
      offset.set(h)
      settle(halfDetent.get())
    }
  }

  const pan = Gesture.Pan()
    .simultaneousWithExternalGesture(native)
    .onBegin(() => {
      start.set(offset.get())
    })
    .onUpdate((e) => {
      // A list scrolled down keeps its own drag; at its top, a pull down moves the sheet.
      if (scrollY.get() > 0 && offset.get() <= 0) {
        start.set(offset.get() - e.translationY)
        return
      }
      // Above the top detent the list scrolls instead; the sheet stays.
      offset.set(Math.max(0, start.get() + e.translationY))
    })
    .onEnd((e) => {
      const h = height.get()
      if (offset.get() > h * DISMISS + halfDetent.get() || e.velocityY > FLING) {
        settle(h, e.velocityY)
        scheduleOnRN(haptic, 'dragEnd')
        scheduleOnRN(onClose)
        return
      }
      if (tall) {
        // Two detents: the nearer one, or the one the fling points at.
        const toFull = e.velocityY < -FLING || offset.get() < halfDetent.get() / 2
        settle(toFull ? 0 : halfDetent.get(), e.velocityY)
      } else {
        settle(0, e.velocityY)
      }
    })

  // The keyboard's height counts the navigation bar, which the sheet's bottom padding already
  // clears: lift by the rest, so the content sits right on the keyboard. A tall sheet (a form)
  // already reaches the status bar: it goes to its full detent and its content ends above the
  // keyboard instead (bottom padding), so its top stays on screen.
  const bottomInset = insets.bottom
  useAnimatedReaction(
    () => keyboard.height.get() < -bottomInset,
    (shown, before) => {
      if (tall && shown && !before && offset.get() > 0) settle(0)
    },
  )
  const sheet = useAnimatedStyle(() => {
    const over = Math.max(0, -keyboard.height.get() - bottomInset)
    return tall
      ? { transform: [{ translateY: offset.get() }], paddingBottom: bottomInset + over }
      : { transform: [{ translateY: offset.get() - over }] }
  })
  const scrim = useAnimatedStyle(() => ({
    opacity:
      height.get() === 0 ? 0 : interpolate(offset.get(), [0, height.get()], [0.4, 0], 'clamp'),
  }))

  const maxHeight = window.height - insets.top - (tall ? 0 : 24)
  return (
    <View style={styles.fill}>
      <Animated.View style={[styles.scrim, scrim]}>
        <View style={styles.fill} onTouchEnd={onClose} />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View
          accessibilityViewIsModal
          accessibilityActions={[{ name: 'escape', label: closeLabel }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'escape') onClose()
          }}
          onAccessibilityEscape={onClose}
          onLayout={onLayout}
          style={[
            styles.sheet,
            { maxHeight, paddingBottom: insets.bottom, height: tall ? maxHeight : undefined },
            sheet,
          ]}
        >
          <View style={styles.handleArea}>
            <View style={styles.handle} />
          </View>
          <Ctx.Provider value={{ scrollY, native, offset }}>{children}</Ctx.Provider>
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

/**
 * A list inside a sheet: scrolls on its own, and hands a downward drag to the sheet when at its
 * top. While the sheet moves, the list stays put.
 */
export function SheetScrollView(props: ScrollViewProps) {
  const ctx = useContext(Ctx)
  const ref = useAnimatedRef<Animated.ScrollView>()
  // Only the shared values go into the worklet: the context also holds the native gesture, which
  // a worklet can't copy (it threw on opening the sheet, and the screen went blank).
  const scrollY = ctx?.scrollY
  const offset = ctx?.offset
  const onScroll = useAnimatedScrollHandler((e) => {
    if (!scrollY || !offset) return
    // The sheet is below its top detent: keep the list at its top while the sheet is dragged.
    if (offset.get() > 0.5) {
      scrollTo(ref, 0, 0, false)
      scrollY.set(0)
      return
    }
    scrollY.set(e.contentOffset.y)
  })
  // Android scrolls a focused field into view only when it gets focus, before the keyboard has
  // shrunk the sheet's content: once the keyboard is up, the focused field is brought above it.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', (e) => {
      const input = TextInput.State.currentlyFocusedInput()
      const list = ref.current
      if (!input || !list) return
      input.measureInWindow((_x, y, _w, h) => {
        const visible = Dimensions.get('window').height - e.endCoordinates.height - 24
        const overflow = y + h - visible
        if (overflow > 0) list.scrollTo({ y: (scrollY?.get() ?? 0) + overflow, animated: true })
      })
    })
    return () => sub.remove()
  }, [ref, scrollY])
  const list = (
    <Animated.ScrollView
      ref={ref}
      {...props}
      onScroll={onScroll}
      scrollEventThrottle={16}
      bounces={false}
      overScrollMode="never"
    />
  )
  return ctx ? <GestureDetector gesture={ctx.native}>{list}</GestureDetector> : list
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: color.scrim },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.surfaceContainerLow,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  handleArea: { alignItems: 'center', paddingVertical: 16 },
  handle: {
    width: 32,
    height: 4,
    borderRadius: 2,
    backgroundColor: color.onSurfaceVariant,
    opacity: 0.4,
  },
})
