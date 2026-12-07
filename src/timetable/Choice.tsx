import { Children, isValidElement, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { Chip as KitChip } from '@/components/Chip'
import { Icon } from '@/components/Icon'
import { usePress } from '@/components/press'
import { haptic } from '@/design/haptics'
import { color, radius, type } from '@/theme'

/** A grouped list of choices (D's list: 2 dp gaps, the group's outer corners rounded). */
export function ChoiceList({ children }: { children: ReactNode }) {
  const items = Children.toArray(children).filter(isValidElement)
  return <View style={styles.list}>{items}</View>
}

/**
 * One row to choose: a title, an optional second line, and the choice's mark. `role` is `radio`
 * for one-of-many picks (a radio mark, selected rows on `secondaryContainer`) and `button` for rows
 * that go on to the next step (a chevron; "Yours" on the one the student has now).
 */
export function ChoiceRow({
  title,
  subtitle,
  selected = false,
  role = 'radio',
  onPress,
  first = false,
  last = false,
  badge,
}: {
  title: string
  subtitle?: string
  selected?: boolean
  role?: 'radio' | 'button'
  onPress: () => void
  first?: boolean
  last?: boolean
  /** A small chip after the title ("Yours"). */
  badge?: string
}) {
  const press = usePress()
  const ink = selected && role === 'radio' ? color.onSecondaryContainer : color.onSurface
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { checked: selected } : { selected }}
      accessibilityLabel={[title, badge, subtitle].filter(Boolean).join(', ')}
      onPress={() => {
        if (role === 'radio' && !selected) haptic('selection')
        onPress()
      }}
      {...press.handlers}
      style={[
        styles.row,
        {
          backgroundColor:
            selected && role === 'radio' ? color.secondaryContainer : color.surfaceContainer,
        },
        first && styles.first,
        last && styles.last,
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink }, press.layer]} />
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <Text style={[type.bodyL, { color: ink }, styles.shrink]}>{title}</Text>
          {badge ? <KitChip kind="small" label={badge} /> : null}
        </View>
        {subtitle ? (
          <Text
            style={[
              type.bodyM,
              { color: selected && role === 'radio' ? ink : color.onSurfaceVariant },
            ]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {role === 'radio' ? (
        <View style={[styles.radio, selected && styles.radioOn]}>
          {selected ? <View style={styles.radioDot} /> : null}
        </View>
      ) : (
        <Icon name="chevronRight" color={color.onSurfaceVariant} />
      )}
    </Pressable>
  )
}

/** A selectable filter chip: "Year 4", "2.1". */
export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string
  selected: boolean
  onPress: () => void
}) {
  return <KitChip kind="filter" label={label} selected={selected} onPress={onPress} />
}

const styles = StyleSheet.create({
  list: { gap: 2 },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.xs,
    overflow: 'hidden',
  },
  first: { borderTopLeftRadius: radius.lgInc, borderTopRightRadius: radius.lgInc },
  last: { borderBottomLeftRadius: radius.lgInc, borderBottomRightRadius: radius.lgInc },
  text: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  shrink: { flexShrink: 1 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: color.onSurfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: color.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.primary },
})
