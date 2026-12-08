import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { haptic } from '@/design/haptics'
import { fade, springs } from '@/design/motion'
import { color, shadow, type } from '@/theme'

import { Icon, type IconName } from './Icon'
import { Text } from './Text'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: IconName
}

/**
 * A segmented control with a sliding thumb (the web's `Segmented`): the thumb moves to the choice
 * (`spatialFast`, `elevation-1`), a `selection` haptic on a change. A radio group for TalkBack.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  small = false,
  label,
}: {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  small?: boolean
  /** The group's name for TalkBack ("View"). */
  label: string
}) {
  const reduced = useReducedMotion()
  const [width, setWidth] = useState(0)
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )
  const x = useSharedValue(index)
  useEffect(() => {
    x.set(reduced ? withTiming(index, fade) : withSpring(index, springs.spatialFast))
  }, [index, reduced, x])
  const segment = width > 0 ? (width - 8) / options.length : 0
  const thumb = useAnimatedStyle(() => ({
    width: segment,
    transform: [{ translateX: x.get() * segment }],
  }))
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={styles.track}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 ? <Animated.View style={[styles.thumb, thumb]} /> : null}
      {options.map((o) => {
        const on = o.value === value
        const ink = on ? color.onSurface : color.onSurfaceVariant
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            onPress={() => {
              if (on) return
              haptic('selection')
              onChange(o.value)
            }}
            style={[styles.segment, { minHeight: small ? 36 : 40 }]}
          >
            {o.icon ? <Icon name={o.icon} size={18} color={ink} /> : null}
            <Text
              style={[type.labelL, { color: ink }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
              {o.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 999,
    backgroundColor: color.surfaceContainerHigh,
  },
  thumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 999,
    backgroundColor: color.secondaryContainer,
    boxShadow: shadow.elevation1,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
})
