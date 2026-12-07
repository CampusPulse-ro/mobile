import { useState, type ReactNode } from 'react'
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { color, type } from '@/theme'

import { IconButton } from './Button'

export const BAR = 64

/** The scroll state a top app bar follows: pass `onScroll` to the screen's Animated scroll view. */
export function useAppBarScroll() {
  const scrollY = useSharedValue(0)
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y)
  })
  return { scrollY, onScroll }
}

/**
 * D's top app bar (the web's `TopAppBar`). Large (top-level screens): the headline and subtitle
 * sit in the scroll content (`LargeTitle`); this sticky 64 dp bar shows the small title once the
 * headline has passed under it (`effectsFast`) and lifts from `surface` to `surfaceContainer` while
 * content runs under it. Small (pushed screens): back, title, actions. It pads the status bar and
 * extends its colour under it (edge to edge).
 */
export function TopAppBar({
  title,
  scrollY,
  large = false,
  titleBottom = 0,
  onBack,
  backLabel,
  actions,
  center,
}: {
  title: string
  scrollY?: SharedValue<number>
  large?: boolean
  /** Where the large headline ends, in scroll content (from `LargeTitle`'s layout). */
  titleBottom?: number
  onBack?: () => void
  backLabel?: string
  actions?: ReactNode
  center?: ReactNode
}) {
  const insets = useSafeAreaInsets()
  const container = useAnimatedStyle(() => {
    const y = scrollY?.get() ?? 0
    return {
      backgroundColor: interpolateColor(
        Math.min(1, Math.max(0, y / 8)),
        [0, 1],
        [color.surface, color.surfaceContainer],
      ),
    }
  })
  const small = useAnimatedStyle(() => {
    if (!large) return { opacity: 1 }
    const y = scrollY?.get() ?? 0
    return { opacity: interpolate(y, [titleBottom - BAR - 24, titleBottom - BAR], [0, 1], 'clamp') }
  })
  return (
    <Animated.View
      style={[styles.bar, { paddingTop: insets.top, height: BAR + insets.top }, container]}
    >
      {onBack && backLabel ? (
        <IconButton icon="arrowBack" label={backLabel} onPress={onBack} tint={color.onSurface} />
      ) : (
        <View style={styles.gap} />
      )}
      <Animated.View
        style={[styles.titleBox, small]}
        importantForAccessibility={large ? 'no-hide-descendants' : 'auto'}
      >
        {center ?? (
          <Text
            style={[type.titleL, styles.title]}
            numberOfLines={1}
            accessibilityRole={large ? undefined : 'header'}
            maxFontSizeMultiplier={1.5}
          >
            {title}
          </Text>
        )}
      </Animated.View>
      <View style={styles.actions}>{actions}</View>
    </Animated.View>
  )
}

/** The large headline and subtitle at the top of a top-level screen's scroll content. */
export function LargeTitle({
  title,
  subtitle,
  below,
  onBottom,
}: {
  title: string
  subtitle?: string
  below?: ReactNode
  /** Reports where the headline ends, for the sticky bar's small title. */
  onBottom?: (y: number) => void
}) {
  const [, setH] = useState(0)
  return (
    <View
      style={styles.large}
      onLayout={(e: LayoutChangeEvent) => {
        const { y, height } = e.nativeEvent.layout
        setH(height)
        onBottom?.(y + height)
      }}
    >
      <Text
        style={[type.headlineM, styles.title]}
        accessibilityRole="header"
        maxFontSizeMultiplier={1.5}
        numberOfLines={3}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text style={[type.bodyL, styles.subtitle]} maxFontSizeMultiplier={1.5}>
          {subtitle}
        </Text>
      ) : null}
      {below}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    gap: 4,
  },
  gap: { width: 12 },
  titleBox: { flex: 1, justifyContent: 'center' },
  title: { color: color.onSurface },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 0, paddingRight: 4 },
  large: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 4 },
  subtitle: { color: color.onSurfaceVariant },
})
