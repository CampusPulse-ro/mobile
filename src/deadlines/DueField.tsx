import DateTimePicker from '@expo/ui/community/datetime-picker'
import { getCalendars } from 'expo-localization'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { Icon } from '@/components/Icon'
import { usePress } from '@/components/press'
import { Text } from '@/components/Text'
import { useDateTimeFormat } from '@/i18n/format'
import { campusInstant } from '@/timetable/dates'
import { color, radius, space, type } from '@/theme'

/**
 * A deadline's due date and time, as campus wall-clock values (`YYYY-MM-DD`, `HH:mm`), like every
 * time in the app. The pickers are `@expo/ui`'s (already in the app's native build): Material 3
 * dialogs on Android, opened from the two rows; inline pickers on iOS.
 *
 * The pickers work in the phone's own zone. They're given, and read back, the wall-clock values
 * only, so a phone set to another zone still picks campus times.
 */
export function DueField({
  date,
  time,
  onChange,
}: {
  date: string
  time: string
  onChange: (date: string, time: string) => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const [open, setOpen] = useState<'date' | 'time' | null>(null)
  // The keyboard goes first: closing a dialog gives focus back to the field that had it, so the
  // keyboard came back up over the form's button after every pick.
  const openPicker = (which: 'date' | 'time') => {
    Keyboard.dismiss()
    setOpen(which)
  }
  const instant = campusInstant(date, time)
  const value = asPhoneTime(date, time)
  const is24Hour = getCalendars()[0]?.uses24hourClock ?? true
  const buttons = {
    positiveButton: { label: t('deadlines.form.ok') },
    negativeButton: { label: t('deadlines.form.cancel') },
  }

  if (Platform.OS === 'ios') {
    return (
      <View style={styles.field}>
        <Text style={[type.labelL, styles.label]}>{t('deadlines.form.due')}</Text>
        <View style={styles.iosRow}>
          <DateTimePicker
            value={value}
            mode="date"
            display="compact"
            themeVariant="dark"
            accentColor={color.primary}
            onValueChange={(_, picked) => onChange(dateOf(picked), time)}
          />
          <DateTimePicker
            value={value}
            mode="time"
            display="compact"
            themeVariant="dark"
            accentColor={color.primary}
            onValueChange={(_, picked) => onChange(date, timeOf(picked))}
          />
        </View>
      </View>
    )
  }

  return (
    <View style={styles.field}>
      <Text style={[type.labelL, styles.label]}>{t('deadlines.form.due')}</Text>
      <View style={styles.rows}>
        <FieldButton
          icon="event"
          label={t('deadlines.form.date')}
          value={format.date(instant)}
          onPress={() => openPicker('date')}
          wide
        />
        <FieldButton
          icon="schedule"
          label={t('deadlines.form.time')}
          value={format.time(instant)}
          onPress={() => openPicker('time')}
        />
      </View>
      <Text style={[type.bodyS, styles.hint]}>{t('deadlines.form.campusTime')}</Text>
      {/* Each dialog opens when it's mounted, and is unmounted again when it answers. */}
      {open === 'date' ? (
        <DateTimePicker
          value={value}
          mode="date"
          presentation="dialog"
          accentColor={color.primary}
          {...buttons}
          onValueChange={(_, picked) => {
            setOpen(null)
            onChange(dateOf(picked), time)
          }}
          onDismiss={() => setOpen(null)}
        />
      ) : null}
      {open === 'time' ? (
        <DateTimePicker
          value={value}
          mode="time"
          presentation="dialog"
          is24Hour={is24Hour}
          accentColor={color.primary}
          {...buttons}
          onValueChange={(_, picked) => {
            setOpen(null)
            onChange(date, timeOf(picked))
          }}
          onDismiss={() => setOpen(null)}
        />
      ) : null}
    </View>
  )
}

function FieldButton({
  icon,
  label,
  value,
  onPress,
  wide = false,
}: {
  icon: 'event' | 'schedule'
  label: string
  value: string
  onPress: () => void
  wide?: boolean
}) {
  const { t } = useTranslation()
  const press = usePress({ radius: radius.lg })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      accessibilityHint={t('deadlines.form.changeHint')}
      onPress={onPress}
      style={wide ? styles.wide : styles.narrow}
      {...press.handlers}
    >
      <Animated.View style={[styles.button, press.shape]}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: color.onSurface }, press.layer]}
        />
        <Icon name={icon} size={20} color={color.onSurfaceVariant} />
        <View style={styles.buttonText}>
          <Text style={[type.bodyS, styles.muted]}>{label}</Text>
          <Text style={[type.bodyL, styles.value]} numberOfLines={2}>
            {value}
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

/** A phone-local Date showing the campus wall-clock date and time, for the pickers. */
function asPhoneTime(date: string, time: string): Date {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number)
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  return new Date(year, month - 1, day, hours, minutes)
}

function dateOf(picked: Date): string {
  return `${picked.getFullYear()}-${pad(picked.getMonth() + 1)}-${pad(picked.getDate())}`
}

function timeOf(picked: Date): string {
  return `${pad(picked.getHours())}:${pad(picked.getMinutes())}`
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { color: color.onSurfaceVariant },
  rows: { flexDirection: 'row', gap: space.sm },
  iosRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  wide: { flex: 3 },
  narrow: { flex: 2 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceContainerHighest,
    overflow: 'hidden',
  },
  buttonText: { flex: 1, minWidth: 0 },
  hint: { color: color.onSurfaceVariant, paddingHorizontal: 4 },
  muted: { color: color.onSurfaceVariant },
  value: { color: color.onSurface, fontVariant: ['tabular-nums'] },
})
