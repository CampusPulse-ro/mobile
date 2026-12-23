import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { Chip } from '@/components/Chip'
import { Icon } from '@/components/Icon'
import { List, ListItem } from '@/components/List'
import { openLink } from '@/components/openLink'
import { SubjectAvatar } from '@/components/Shape'
import { Sheet, SheetScrollView } from '@/components/Sheet'
import { hhmm } from '@/shared/timetable/dates'
import {
  classKind,
  KIND_ICON,
  phaseOf,
  shortOf,
  timeRange,
  weekOf,
  type Cls,
  type Now,
  type SubjectLook,
} from '@/shared/timetable/model'
import { color, type } from '@/theme'

import type { Semester } from './api'
import { isOnline, useTimetableText } from './hooks'
import { openDirections, useLocationText } from './location'

/**
 * A class in detail, as a bottom sheet (the web phone's `ClassDetail`): what it is, where it stands
 * now (the live role), when, where the room is (building, floor, directions), who teaches it, the
 * timetable's note, and its course on Campus Virtual. Drag down, Back or the scrim closes it.
 */
export function ClassSheet({
  c,
  now,
  look,
  semester,
  onClose,
}: {
  c: Cls | null
  now: Now
  look: SubjectLook | undefined
  semester: Semester | null | undefined
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <Sheet open={c != null} onClose={onClose} closeLabel={t('timetable.detail.close')}>
      {c ? <ClassDetail c={c} now={now} look={look} semester={semester} /> : null}
    </Sheet>
  )
}

function ClassDetail({
  c,
  now,
  look,
  semester,
}: {
  c: Cls
  now: Now
  look: SubjectLook | undefined
  semester: Semester | null | undefined
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const place = useLocationText()
  const phase = phaseOf(c, now)
  const week = weekOf(semester, c.date)
  const isLive = phase === 'now' || (phase === 'future' && c.date === now.date)
  const live =
    phase === 'now'
      ? t('timetable.detail.nowLeft', { left: text.duration(c.end - now.minutes) })
      : phase === 'past'
        ? c.date === now.date
          ? t('timetable.detail.endedAt', { time: hhmm(c.end) })
          : t('timetable.detail.wasOn', { day: text.longDate(c.date) })
        : c.date === now.date
          ? t('timetable.detail.startsIn', { left: text.duration(c.start - now.minutes) })
          : text.relativeDay(c.date, now.date)
  const where = place(c.o.roomLocation)
  const room = !c.o.room
    ? t('timetable.noRoom')
    : isOnline(c.o.room)
      ? c.o.room
      : t('timetable.detail.roomCode', { room: c.o.room })
  const building = c.o.roomLocation?.building
  const url = c.o.campusVirtualUrl

  return (
    <SheetScrollView contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <SubjectAvatar
          short={shortOf(c.o)}
          tone={look?.tone ?? 4}
          shape={look?.shape ?? 'circle'}
          size={52}
        />
        <View style={styles.chips}>
          <Chip kind="small" icon={KIND_ICON[classKind(c)]} label={text.kinds(c.o.kinds)} />
          {c.o.optional ? <Chip kind="small" label={t('timetable.detail.optional')} /> : null}
        </View>
      </View>
      <Text style={[type.headlineS, styles.ink]} accessibilityRole="header">
        {c.o.subject}
      </Text>
      <Text
        style={[type.titleM, { color: isLive ? color.live : color.onSurfaceVariant }]}
        accessibilityLiveRegion="polite"
      >
        {capitalise(live)}
      </Text>
      <List style={styles.list}>
        <ListItem
          icon="schedule"
          headline={timeRange(c)}
          supporting={
            week
              ? t('timetable.detail.dayAndWeek', { day: text.longDate(c.date), week })
              : text.longDate(c.date)
          }
        />
        <ListItem
          icon="locationOn"
          headline={
            room
          }
          supporting={
            where && building ? (
              <View style={styles.where}>
                <Text style={[type.bodyM, styles.muted]}>{where}</Text>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={t('location.directionsTo', { name: building.shortName })}
                  onPress={() => void openDirections(building)}
                  hitSlop={12}
                  style={styles.directions}
                >
                  <Icon name="directions" size={16} color={color.primary} />
                  <Text style={[type.labelL, styles.link]}>{t('location.directions')}</Text>
                </Pressable>
              </View>
            ) : undefined
          }
          accessibilityLabel={[
            room,
            where,
          ]
            .filter(Boolean)
            .join(', ')}
        />
        <ListItem
          icon="person"
          headline={c.o.teacher ?? t('timetable.detail.noTeacher')}
          supporting={c.o.teacher ? undefined : t('timetable.detail.noTeacherWhy')}
        />
        {c.o.note ? <ListItem icon="info" headline={c.o.note} /> : null}
        {url ? (
          <ListItem
            icon="menuBook"
            headline={t('timetable.detail.campusVirtual')}
            supporting={t('timetable.detail.campusVirtualWhy')}
            trailing={<Icon name="openInNew" size={20} color={color.onSurfaceVariant} />}
            onPress={() => openLink(url)}
            accessibilityRole="link"
          />
        ) : null}
      </List>
      {c.o.optional ? (
        <Text style={[type.bodyS, styles.muted, styles.chosen]}>
          {t('timetable.detail.chosen')}
        </Text>
      ) : null}
    </SheetScrollView>
  )
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  list: { marginTop: 14 },
  where: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
  directions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  link: { color: color.primary },
  chosen: { marginTop: 12, paddingHorizontal: 4 },
})
