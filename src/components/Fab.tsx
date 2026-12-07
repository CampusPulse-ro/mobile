import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { fade, springs } from '@/design/motion'
import { color, radius, shadow, type } from '@/theme'

import { Icon, type IconName } from './Icon'
import { usePress } from './press'

/**
 * M3's extended FAB (the web's `cp-fab`): `primaryContainer`, `elevation-3`; collapses to its icon
 * while the list scrolls down and extends on scroll up (`spatialFast` width).
 */
export function Fab({
  icon,
  label,
  onPress,
  extended = true,
}: {
  icon: IconName
  label: string
  onPress: () => void
  extended?: boolean
}) {
  const reduced = useReducedMotion()
  const [full, setFull] = useState(0)
  const e = useSharedValue(extended ? 1 : 0)
  useEffect(() => {
    e.set(
      reduced
        ? withTiming(extended ? 1 : 0, fade)
        : withSpring(extended ? 1 : 0, springs.spatialFast),
    )
  }, [extended, reduced, e])
  const press = usePress({ radius: radius.lg, pressedRadius: radius.md })
  const box = useAnimatedStyle(() => ({ width: full ? 56 + (full - 56) * e.get() : undefined }))
  const text = useAnimatedStyle(() => ({ opacity: e.get() }))
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      {...press.handlers}
    >
      <Animated.View style={[styles.fab, box, press.shape]}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: color.onPrimaryContainer },
            press.layer,
          ]}
        />
        <Icon name={icon} color={color.onPrimaryContainer} />
        <Animated.View style={text}>
          <Text style={[styles.label]} numberOfLines={1}>
            {label}
          </Text>
        </Animated.View>
      </Animated.View>
      {/* Measures the extended width once, off screen. */}
      <View
        style={styles.measure}
        pointerEvents="none"
        onLayout={(ev) => setFull(ev.nativeEvent.layout.width)}
      >
        <View style={styles.fabShape}>
          <Icon name={icon} color="transparent" />
          <Text style={styles.label}>{label}</Text>
        </View>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  fab: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 16,
    paddingRight: 20,
    borderRadius: radius.lg,
    backgroundColor: color.primaryContainer,
    boxShadow: shadow.elevation3,
    overflow: 'hidden',
  },
  fabShape: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 16,
    paddingRight: 20,
    height: 56,
  },
  measure: { position: 'absolute', opacity: 0, left: -1000 },
  label: { ...type.labelL, fontSize: 16, lineHeight: 24, color: color.onPrimaryContainer },
})
