import type { ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { color, radius, shadow, space } from '@/theme'

/**
 * A viewer's toolbar (`mobile-d/04` §4.2): a floating `surfaceContainerHigh` pill at the bottom,
 * in thumb reach, above the navigation bar.
 */
export function Toolbar({ children, visible = true }: { children: ReactNode; visible?: boolean }) {
  const insets = useSafeAreaInsets()
  if (!visible) return null
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(150)}
      style={[styles.bar, { bottom: insets.bottom + space.lg }]}
    >
      {children}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    borderRadius: radius.full,
    backgroundColor: color.surfaceContainerHigh,
    boxShadow: shadow.elevation2,
  },
})
