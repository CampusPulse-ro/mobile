import { Children, isValidElement, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated from 'react-native-reanimated'

import { color, radius, type } from '@/theme'

import { Icon, type IconName } from './Icon'
import { usePress } from './press'

/**
 * A grouped list (the web's `List`): 2 dp gaps, the group's outer corners `lg-inc` (20), the inner
 * ones `xs` (4). Children are `ListItem`s (or anything that takes `first`/`last`).
 */
export function List({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const items = Children.toArray(children).filter(isValidElement)
  return (
    <View style={[styles.list, style]}>
      {items.map((child, i) => (
        <Position key={child.key ?? i} first={i === 0} last={i === items.length - 1}>
          {child}
        </Position>
      ))}
    </View>
  )
}

/** Corners by position, given to the item through context-free wrapping. */
function Position({
  first,
  last,
  children,
}: {
  first: boolean
  last: boolean
  children: ReactNode
}) {
  return (
    <View style={[styles.position, first && styles.first, last && styles.last]}>{children}</View>
  )
}

/**
 * A list row (the web's `ListItem`): a leading icon or element, a headline (body-l) and an optional
 * supporting line, a trailing element, pressable when it has `onPress`. One TalkBack element whose
 * label is `accessibilityLabel` or the headline and supporting text.
 */
export function ListItem({
  icon,
  leading,
  headline,
  supporting,
  trailing,
  onPress,
  onLongPress,
  danger = false,
  selected = false,
  past = false,
  three = false,
  chevron = false,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = 'button',
}: {
  icon?: IconName
  leading?: ReactNode
  headline: string | ReactNode
  supporting?: string | ReactNode
  trailing?: ReactNode
  onPress?: () => void
  onLongPress?: () => void
  danger?: boolean
  selected?: boolean
  past?: boolean
  three?: boolean
  chevron?: boolean
  accessibilityLabel?: string
  accessibilityHint?: string
  accessibilityRole?: 'button' | 'link' | 'none'
}) {
  const press = usePress()
  const ink = danger ? color.error : selected ? color.onSecondaryContainer : color.onSurface
  const bg = selected
    ? color.secondaryContainer
    : past
      ? color.surfaceContainerLow
      : color.surfaceContainer
  const label =
    accessibilityLabel ??
    [headline, supporting].filter((x): x is string => typeof x === 'string').join(', ')
  const body = (
    <View style={[styles.item, three && styles.three, { backgroundColor: bg }]}>
      {onPress ? (
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink }, press.layer]} />
      ) : null}
      {leading ??
        (icon ? <Icon name={icon} color={danger ? color.error : color.onSurfaceVariant} /> : null)}
      <View style={styles.body}>
        {typeof headline === 'string' ? (
          <Text style={[type.bodyL, { color: ink }]}>{headline}</Text>
        ) : (
          headline
        )}
        {typeof supporting === 'string' ? (
          <Text style={[type.bodyM, { color: color.onSurfaceVariant }]}>{supporting}</Text>
        ) : (
          supporting
        )}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {chevron ? <Icon name="chevronRight" color={color.onSurfaceVariant} /> : null}
    </View>
  )
  if (!onPress && !onLongPress)
    return (
      <View accessible accessibilityLabel={label}>
        {body}
      </View>
    )
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected }}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={400}
      {...press.handlers}
    >
      {body}
    </Pressable>
  )
}

/** A section's title above a list (the web's `cp-section-title`): label-l, primary, a header. */
export function SectionTitle({ children, trailing }: { children: string; trailing?: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={[type.labelL, styles.sectionText]} accessibilityRole="header">
        {children}
      </Text>
      {trailing}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: 2 },
  position: { borderRadius: radius.xs, overflow: 'hidden' },
  first: { borderTopLeftRadius: radius.lgInc, borderTopRightRadius: radius.lgInc },
  last: { borderBottomLeftRadius: radius.lgInc, borderBottomRightRadius: radius.lgInc },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  three: { minHeight: 72 },
  body: { flex: 1, minWidth: 0 },
  trailing: { alignItems: 'flex-end' },
  section: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 24,
    paddingBottom: 8,
    paddingHorizontal: 4,
  },
  sectionText: { color: color.primary, fontFamily: 'RobotoFlex-SemiBold' },
})
