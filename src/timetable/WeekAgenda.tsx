import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'

import { Icon } from '@/components/Icon'
import {
  classesOn,
  dayOffOf,
  shortOf,
  type Cls,
  type Now,
  type SubjectLook,
} from '@/shared/timetable/model'
import { color, space, type } from '@/theme'

import type { Semester } from './api'
import { ClassRow } from './ClassRow'
import { useTimetableText } from './hooks'

/**
 * The week as a list (the web's `WeekAgenda`): each day a section with its classes as Today's
 * rows, a day off saying why. The readable path with TalkBack.
 */
export function WeekAgenda({
  days,
  classes,
  looks,
  semester,
  now,
  onOpen,
}: {
  days: string[]
  classes: Cls[]
  looks: Map<string, SubjectLook>
  semester: Semester | null | undefined
  now: Now
  onOpen: (c: Cls) => void
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  return (
    <View style={styles.agenda}>
      {days.map((d) => {
        const dayClasses = classesOn(classes, d)
        const off = dayOffOf(semester, d)
        const isToday = d === now.date
        return (
          <View key={d} style={styles.day}>
            <Text
              style={[type.titleS, { color: isToday ? color.primary : color.onSurface }]}
              accessibilityRole="header"
            >
              {isToday ? t('timetable.dayToday', { day: text.longDate(d) }) : text.longDate(d)}
            </Text>
            {dayClasses.length === 0 ? (
              <View style={styles.empty}>
                <Icon
                  name={
                    off ? (off.kind === 'holiday' ? 'celebration' : 'weekend') : 'eventAvailable'
                  }
                  size={20}
                  color={color.onSurfaceVariant}
                />
                <Text style={[type.bodyM, styles.muted]}>
                  {off?.name
                    ? t('timetable.offNoClasses', { name: text.calendarName(off.name) })
                    : t('timetable.noClasses')}
                </Text>
              </View>
            ) : (
              <View style={styles.list}>
                {dayClasses.map((c, i) => (
                  <ClassRow
                    key={c.key}
                    c={c}
                    now={now}
                    look={looks.get(shortOf(c.o))}
                    onOpen={onOpen}
                    first={i === 0}
                    last={i === dayClasses.length - 1}
                  />
                ))}
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  agenda: { gap: space.lg, paddingTop: space.sm },
  day: { gap: space.sm },
  list: { gap: 2 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs },
  muted: { color: color.onSurfaceVariant },
})
