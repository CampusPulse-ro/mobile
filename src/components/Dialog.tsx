import { useEffect, useState, type ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { fade, springs } from '@/design/motion'
import { color, radius, type } from '@/theme'

import { Icon, type IconName } from './Icon'
import { ShapeBadge } from './Shape'

/**
 * An M3 basic dialog in its own window (TalkBack stays inside; system Back is Cancel): the scrim
 * at 40 %, the dialog scaling 0.9 → 1 while it fades in (`spatialDefault` / `effectsDefault`).
 * For the confirmations that name what changes (L2, L3). `actions` are buttons, Cancel first.
 */
export function Dialog({
  open,
  onClose,
  title,
  icon,
  children,
  actions,
  busy = false,
}: {
  open: boolean
  /** Cancel: the scrim, system Back. Not while `busy`. */
  onClose: () => void
  title: string
  icon?: IconName
  children?: ReactNode
  actions: ReactNode
  busy?: boolean
}) {
  const reduced = useReducedMotion()
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  const t = useSharedValue(0)
  useEffect(() => {
    if (!mounted) return
    const done = () => setMounted(false)
    if (open) t.set(reduced ? withTiming(1, fade) : withSpring(1, springs.spatialDefault))
    else
      t.set(
        withTiming(0, fade, (fin) => {
          if (fin) scheduleOnRN(done)
        }),
      )
  }, [open, mounted, reduced, t])
  const scrim = useAnimatedStyle(() => ({ opacity: Math.min(1, t.get()) * 0.4 }))
  // A field in it stays above the keyboard: the dialog centres in what is left of the screen.
  const keyboard = useReanimatedKeyboardAnimation()
  const room = useAnimatedStyle(() => ({ paddingBottom: 24 - keyboard.height.get() }))
  const card = useAnimatedStyle(() => ({
    opacity: Math.min(1, t.get() * 1.4),
    transform: [{ scale: reduced ? 1 : 0.9 + 0.1 * t.get() }],
  }))
  if (!mounted) return null
  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={() => {
        if (!busy) onClose()
      }}
    >
      <Animated.View style={[styles.center, room]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrim]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!busy) onClose()
            }}
            accessible={false}
          />
        </Animated.View>
        <Animated.View style={[styles.dialog, card]} accessibilityViewIsModal>
          {icon ? (
            <View style={styles.icon}>
              <ShapeBadge shape="cookie9" size={48} fill={color.secondaryContainer}>
                <Icon name={icon} color={color.onSecondaryContainer} />
              </ShapeBadge>
            </View>
          ) : null}
          <Text
            style={[type.headlineS, styles.title, icon && styles.centered]}
            accessibilityRole="header"
          >
            {title}
          </Text>
          {typeof children === 'string' ? (
            <Text style={[type.bodyM, styles.body]}>{children}</Text>
          ) : (
            children
          )}
          <View style={styles.actions}>{actions}</View>
        </Animated.View>
      </Animated.View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  scrim: { backgroundColor: color.scrim },
  dialog: {
    width: '100%',
    maxWidth: 560,
    backgroundColor: color.surfaceContainerHigh,
    borderRadius: radius.xl,
    padding: 24,
    gap: 16,
  },
  icon: { alignItems: 'center' },
  title: { color: color.onSurface },
  centered: { textAlign: 'center' },
  body: { color: color.onSurfaceVariant },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 8,
  },
})
