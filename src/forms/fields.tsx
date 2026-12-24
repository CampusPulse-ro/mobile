import { Slider } from '@expo/ui/community/slider'
import DateTimePicker from '@expo/ui/community/datetime-picker'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard, Pressable, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { Button } from '@/components/Button'
import { Icon, type IconName } from '@/components/Icon'
import { usePress } from '@/components/press'
import { Sheet, SheetScrollView } from '@/components/Sheet'
import { Text } from '@/components/Text'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'

import { ChoiceRows, nameOf, type ChoiceItem } from './Choices'

/** A field that opens something to pick from: what is picked, or what to do. */
function PickButton({
  icon,
  label,
  value,
  placeholder,
  disabled,
  onPress,
}: {
  icon: IconName
  label: string
  value: string | null
  placeholder: string
  disabled: boolean
  onPress: () => void
}) {
  const press = usePress({ radius: radius.lg })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? placeholder}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        Keyboard.dismiss()
        onPress()
      }}
      style={styles.flex}
      {...press.handlers}
    >
      <Animated.View style={[styles.button, press.shape]}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: color.onSurface }, press.layer]}
        />
        <Text style={[type.bodyL, styles.flex, value ? styles.ink : styles.muted]}>
          {value ?? placeholder}
        </Text>
        <Icon name={icon} size={20} color={color.onSurfaceVariant} />
      </Animated.View>
    </Pressable>
  )
}

/** The field with a way to leave it empty again, once something is picked. */
function Clearable({
  onClear,
  disabled,
  children,
}: {
  onClear: (() => void) | null
  disabled: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <View style={styles.clearable}>
      {children}
      {onClear ? (
        <Button
          label={t('forms.clear')}
          variant="text"
          size="sm"
          disabled={disabled}
          onPress={onClear}
        />
      ) : null}
    </View>
  )
}

/** One of a list (Moodle's drop-down), picked in a sheet. */
export function ListField({
  items,
  value,
  label,
  disabled = false,
  onChange,
  opener,
}: {
  items: ChoiceItem[]
  value: string | undefined
  label: string
  disabled?: boolean
  onChange: (value: string | undefined) => void
  /** Told how to open the list from elsewhere (a blank tapped in the text). */
  opener?: (open: () => void) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!disabled) opener?.(() => setOpen(true))
  }, [opener, disabled])
  const picked = items.find((item) => item.value === value)
  return (
    <>
      <Clearable onClear={picked ? () => onChange(undefined) : null} disabled={disabled}>
        <PickButton
          icon="keyboardArrowDown"
          label={label}
          value={picked ? nameOf(picked) : null}
          placeholder={t('forms.choose')}
          disabled={disabled}
          onPress={() => setOpen(true)}
        />
      </Clearable>
      <Sheet open={open} onClose={() => setOpen(false)} closeLabel={t('forms.close')}>
        <SheetScrollView contentContainerStyle={styles.sheet}>
          <Text style={[type.titleM, styles.ink]} accessibilityRole="header">
            {label}
          </Text>
          <ChoiceRows
            items={items}
            chosen={value === undefined ? [] : [value]}
            label={label}
            onChoose={([next]) => {
              setOpen(false)
              onChange(next)
            }}
          />
        </SheetScrollView>
      </Sheet>
    </>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
/** Noon that day on the phone: the same day in every zone near ours. */
const noonOf = (iso: string) => {
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

/** "30 November 2026" for a plain date (`YYYY-MM-DD`); anything else as it is. */
export function useDayName() {
  const format = useDateTimeFormat()
  return (iso: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(iso)
      ? format.custom(noonOf(iso), {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: undefined,
        })
      : iso
}

/** A day (`YYYY-MM-DD`), picked in Material's calendar. */
export function DateField({
  value,
  label,
  disabled = false,
  onChange,
}: {
  value: string | undefined
  label: string
  disabled?: boolean
  onChange: (value: string | undefined) => void
}) {
  const { t } = useTranslation()
  const dayName = useDayName()
  /** The day the calendar opens on, while it is open. */
  const [open, setOpen] = useState<Date | null>(null)
  return (
    <>
      <Clearable onClear={value ? () => onChange(undefined) : null} disabled={disabled}>
        <PickButton
          icon="event"
          label={label}
          value={value ? dayName(value) : null}
          placeholder={t('forms.chooseDate')}
          disabled={disabled}
          onPress={() => setOpen(value ? noonOf(value) : new Date())}
        />
      </Clearable>
      {/* The dialog opens when it's mounted, and is unmounted again when it answers. */}
      {open ? (
        <DateTimePicker
          value={open}
          mode="date"
          presentation="dialog"
          accentColor={color.primary}
          positiveButton={{ label: t('forms.ok') }}
          negativeButton={{ label: t('forms.cancel') }}
          onValueChange={(_, picked) => {
            setOpen(null)
            onChange(isoOf(picked))
          }}
          onDismiss={() => setOpen(null)}
        />
      ) : null}
    </>
  )
}

/** A number on a scale, with the scale's words under it and the number it is on. */
export function SliderField({
  value,
  min,
  max,
  step,
  ends,
  label,
  disabled = false,
  onChange,
}: {
  value: number
  min: number
  max: number
  step: number
  /** What the left end, the middle and the right end mean. */
  ends: [string | null, string | null, string | null]
  label: string
  disabled?: boolean
  onChange: (value: number) => void
}) {
  // Steps of 0.1 add up to 0.30000000000000004.
  const exact = (n: number) => Number(n.toFixed(6))
  const move = (by: number) => onChange(exact(Math.min(max, Math.max(min, value + by))))
  const unit = step || (max - min) / 20
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      accessibilityValue={{ min, max, now: value, text: String(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) =>
        move(event.nativeEvent.actionName === 'increment' ? unit : -unit)
      }
      style={styles.slider}
    >
      <Slider
        value={value}
        minimumValue={min}
        maximumValue={max}
        step={step}
        disabled={disabled}
        minimumTrackTintColor={color.primary}
        maximumTrackTintColor={color.secondaryContainer}
        thumbTintColor={color.primary}
        onValueChange={(next) => onChange(exact(next))}
      />
      {ends.some(Boolean) ? (
        <View style={styles.ends}>
          {ends.map((end, i) => (
            <Text
              key={i}
              style={[
                type.bodyS,
                styles.muted,
                styles.flex,
                i > 0 && (i === 1 ? styles.mid : styles.end),
              ]}
            >
              {end ?? ''}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  clearable: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceContainerHigh,
    overflow: 'hidden',
  },
  sheet: { gap: space.md, padding: space.lg, paddingTop: space.sm },
  slider: { gap: space.xs },
  ends: { flexDirection: 'row', gap: space.sm },
  mid: { textAlign: 'center' },
  end: { textAlign: 'right' },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
