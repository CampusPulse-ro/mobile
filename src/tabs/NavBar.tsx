import { forwardRef, useEffect, type ReactNode } from 'react'
import { Pressable, StyleSheet, View, type PressableProps } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Icon, type IconName } from '@/components/Icon'
import { Text } from '@/components/Text'
import { fade, springs } from '@/design/motion'
import { color, type } from '@/theme'

/**
 * D's navigation bar, our own (not Android's bottom navigation): 80 dp plus the gesture area,
 * `surfaceContainer`; the selected destination's filled icon sits in a 64 × 32 pill that grows
 * from its centre (`spatialFast`) while the old one shrinks; its label one weight up. A tab list
 * for TalkBack, each item a tab with its place ("Week, tab, 2 of 4").
 */
export function NavBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: insets.bottom }]}>
      {children}
    </View>
  )
}

export type NavItemProps = Omit<PressableProps, 'children'> & {
  label: string
  icon: IconName
  selectedIcon: IconName
  isFocused?: boolean
  badge?: number
  /** "3 unread", after the label for TalkBack. */
  badgeLabel?: string
  /** "tab, 2 of 3": TalkBack says the item's place in the bar. */
  a11yPosition: string
}

export const NavItem = forwardRef<View, NavItemProps>(function NavItem(
  { label, icon, selectedIcon, isFocused = false, badge, badgeLabel, a11yPosition, ...rest },
  ref,
) {
  const reduced = useReducedMotion()
  const on = useSharedValue(isFocused ? 1 : 0)
  useEffect(() => {
    on.set(
      reduced
        ? withTiming(isFocused ? 1 : 0, fade)
        : withSpring(isFocused ? 1 : 0, springs.spatialFast),
    )
  }, [isFocused, reduced, on])
  const pill = useAnimatedStyle(() => ({
    opacity: Math.min(1, on.get() * 2),
    transform: [{ scaleX: Math.max(0, on.get()) }],
  }))
  return (
    <Pressable
      ref={ref}
      {...rest}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={[label, badge ? (badgeLabel ?? badge) : null, a11yPosition]
        .filter(Boolean)
        .join(', ')}
      style={styles.item}
    >
      <View style={styles.indicatorBox}>
        <Animated.View style={[styles.pill, pill]} />
        <Icon
          name={isFocused ? selectedIcon : icon}
          color={isFocused ? color.onSecondaryContainer : color.onSurfaceVariant}
        />
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText} maxFontSizeMultiplier={1.3}>
              {badge > 99 ? '99+' : String(badge)}
            </Text>
          </View>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
        style={[
          type.labelM,
          isFocused
            ? { color: color.onSurface, fontFamily: 'RobotoFlex-SemiBold' }
            : { color: color.onSurfaceVariant },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: color.surfaceContainer, minHeight: 80 },
  item: { flex: 1, alignItems: 'center', paddingTop: 12, paddingBottom: 16, gap: 4 },
  indicatorBox: { width: 64, height: 32, alignItems: 'center', justifyContent: 'center' },
  pill: {
    ...StyleSheet.absoluteFill,
    borderRadius: 16,
    backgroundColor: color.secondaryContainer,
  },
  badge: {
    position: 'absolute',
    left: 34,
    top: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: color.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { ...type.labelS, color: color.onError, lineHeight: 16 },
})
