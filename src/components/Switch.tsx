import { useEffect } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { haptic } from '@/design/haptics'
import { fade, springs } from '@/design/motion'
import { color, radius, type } from '@/theme'

import { Icon, type IconName } from './Icon'

/** D's M3 switch: the thumb grows and slides (`spatialFast`), with a check when on. */
export function SwitchGraphic({ on, pressed = false }: { on: boolean; pressed?: boolean }) {
  const reduced = useReducedMotion()
  const t = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    t.set(reduced ? withTiming(on ? 1 : 0, fade) : withSpring(on ? 1 : 0, springs.spatialFast))
  }, [on, reduced, t])
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      t.get(),
      [0, 1],
      [color.surfaceContainerHighest, color.primary],
    ),
    borderColor: interpolateColor(t.get(), [0, 1], [color.outline, color.primary]),
  }))
  const size = pressed ? 28 : undefined
  const thumb = useAnimatedStyle(() => {
    const d = size ?? 16 + 8 * t.get()
    return {
      width: d,
      height: d,
      borderRadius: d / 2,
      // Inside the 2 dp border: centres at 14 (off) and 34 (on), as the web's 16 and 36.
      left: 14 + 20 * t.get() - d / 2,
      top: 14 - d / 2,
      backgroundColor: interpolateColor(t.get(), [0, 1], [color.outline, color.onPrimary]),
    }
  })
  const check = useAnimatedStyle(() => ({ opacity: t.get() }))
  return (
    <Animated.View style={[styles.track, track]}>
      <Animated.View style={[styles.thumb, thumb]}>
        <Animated.View style={check}>
          <Icon name="check" size={16} color={color.onPrimaryContainer} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  )
}

/** A list row that is one switch (the web's `SwitchRow`): label, supporting line, icon. */
export function SwitchRow({
  checked,
  onChange,
  label,
  supporting,
  icon,
  disabled = false,
  first = false,
  last = false,
}: {
  checked: boolean
  onChange: (on: boolean) => void
  label: string
  supporting?: string
  icon?: IconName
  disabled?: boolean
  first?: boolean
  last?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={supporting ? `${label}, ${supporting}` : label}
      disabled={disabled}
      onPress={() => {
        haptic(checked ? 'toggleOff' : 'toggleOn')
        onChange(!checked)
      }}
      style={[styles.row, first && styles.first, last && styles.last, disabled && styles.disabled]}
    >
      {icon ? <Icon name={icon} color={color.onSurfaceVariant} /> : null}
      <View style={styles.body}>
        <Text style={[type.bodyL, { color: color.onSurface }]}>{label}</Text>
        {supporting ? (
          <Text style={[type.bodyM, { color: color.onSurfaceVariant }]}>{supporting}</Text>
        ) : null}
      </View>
      <SwitchGraphic on={checked} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  track: { width: 52, height: 32, borderRadius: 16, borderWidth: 2, justifyContent: 'center' },
  thumb: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: color.surfaceContainer,
    borderRadius: radius.xs,
  },
  first: { borderTopLeftRadius: radius.lgInc, borderTopRightRadius: radius.lgInc },
  last: { borderBottomLeftRadius: radius.lgInc, borderBottomRightRadius: radius.lgInc },
  disabled: { opacity: 0.38 },
  body: { flex: 1 },
})
