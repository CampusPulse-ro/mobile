import { Pressable, StyleSheet } from 'react-native'
import Animated from 'react-native-reanimated'

import { haptic } from '@/design/haptics'
import { color, radius, type } from '@/theme'

import { Icon, type IconName } from './Icon'
import { usePress } from './press'
import { Text } from './Text'

/**
 * M3 chips (the web's `cp-chip`): `assist` (an action, tonal), `filter` (a choice: outlined, then
 * secondary-container with a check when selected), `small` (a label, not pressable when no
 * onPress). Chips wrap to a new row rather than clip.
 */
export function Chip({
  label,
  icon,
  onPress,
  kind = 'assist',
  selected = false,
  accessibilityLabel,
}: {
  label: string
  icon?: IconName
  onPress?: () => void
  kind?: 'assist' | 'filter' | 'small' | 'dashed'
  selected?: boolean
  accessibilityLabel?: string
}) {
  const press = usePress({ radius: kind === 'small' ? radius.xs : radius.sm })
  const filterOn = kind === 'filter' && selected
  const bg =
    kind === 'filter'
      ? filterOn
        ? color.secondaryContainer
        : 'transparent'
      : kind === 'dashed'
        ? 'transparent'
        : color.surfaceContainerHigh
  const ink = filterOn
    ? color.onSecondaryContainer
    : kind === 'filter' || kind === 'dashed'
      ? color.onSurfaceVariant
      : color.onSurface
  const body = (
    <Animated.View
      // A new view when a filter chip turns on or off: on Android its check and label weren't
      // drawn after the change while it stayed mounted (the chip showed empty, selected).
      key={filterOn ? 'on' : 'off'}
      style={[
        styles.chip,
        kind === 'small' && styles.small,
        kind === 'filter' && styles.filter,
        { backgroundColor: bg },
        kind === 'filter' && !filterOn && styles.outline,
        kind === 'dashed' && styles.dashed,
        press.shape,
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink }, press.layer]} />
      {filterOn ? (
        <Icon name="check" size={18} color={ink} />
      ) : icon ? (
        <Icon name={icon} size={kind === 'small' ? 16 : 18} color={ink} />
      ) : null}
      <Text
        style={[kind === 'small' ? type.labelM : type.labelL, { color: ink }]}
        maxFontSizeMultiplier={1.5}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Animated.View>
  )
  if (!onPress) return body
  return (
    <Pressable
      accessibilityRole={kind === 'filter' ? 'checkbox' : 'button'}
      accessibilityState={kind === 'filter' ? { checked: selected } : undefined}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => {
        if (kind === 'filter') haptic('selection')
        onPress()
      }}
      hitSlop={8}
      {...press.handlers}
    >
      {body}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    alignSelf: 'flex-start',
    overflow: 'hidden',
  },
  small: { minHeight: 24, paddingHorizontal: 8, gap: 4, borderRadius: radius.xs },
  filter: { minHeight: 40, paddingHorizontal: 16, gap: 8 },
  outline: { borderWidth: 1, borderColor: color.outlineVariant },
  dashed: { borderWidth: 1, borderColor: color.outline, borderStyle: 'dashed' },
})
