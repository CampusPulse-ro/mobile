import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import { useMe } from '@/auth'
import { UptNudge } from '@/auth/UptNudge'
import type { Deadline } from '@/campusVirtual'
import { EmptyState, ErrorState, LoadingState, Pill } from '@/components/States'
import { TabHeader } from '@/components/TabHeader'
import { Button, Screen } from '@/components/ui'
import {
  DeadlineSheet,
  DueSoon,
  ManualDeadlineSheet,
  useDeadlines,
  useManualDeadlines,
  type DueItem,
} from '@/deadlines'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/design/legacy'
import {
  addDays,
  campusInstant,
  campusNoon,
  campusToday,
  ClassRow,
  ClassSheet,
  classKey,
  classTiming,
  dayOff,
  isWeekend,
  meaningfulNotes,
  sortClasses,
  useClassText,
  useLocationText,
  useMyTimetable,
  useNow,
  useSemester,
  useSettings,
  type Occurrence,
} from '@/timetable'

/**
 * Today's classes in time order, the one going on now highlighted, or why there are none; below
 * them the deadlines due soon (Campus Virtual's and the student's own), and while UPT isn't linked,
 * a banner suggesting it.
 */
export default function TodayScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const format = useDateTimeFormat()
  const text = useClassText()
  const locationText = useLocationText()
  const now = useNow()
  const today = campusToday(now)
  const settings = useSettings()
  const semester = useSemester()
  const hasGroup = Boolean(settings.data?.studyGroup)
  const timetable = useMyTimetable(today, today, { enabled: hasGroup })
  const classes = sortClasses(timetable.data?.occurrences ?? [])
  const noClasses = timetable.isSuccess && classes.length === 0
  // Only asked for on a day without classes, to say when the next one is.
  const upcoming = useMyTimetable(addDays(today, 1), addDays(today, 14), {
    enabled: hasGroup && noClasses,
  })
  // Deadlines (Campus Virtual's straight from Moodle, and the student's own): their own states,
  // never in the way of the classes.
  const deadlines = useDeadlines()
  const manualDeadlines = useManualDeadlines()
  const me = useMe()
  const [selected, setSelected] = useState<Occurrence | null>(null)
  const [selectedDeadline, setSelectedDeadline] = useState<Deadline | null>(null)
  const [selectedManualId, setSelectedManualId] = useState<string | null>(null)
  const selectedManual =
    manualDeadlines.data?.find((deadline) => deadline.id === selectedManualId) ?? null
  const openDeadline = (item: DueItem) => {
    if (item.kind === 'manual') setSelectedManualId(item.deadline.id)
    else setSelectedDeadline(item.deadline)
  }
  const [refreshing, setRefreshing] = useState(false)

  const day = campusNoon(today)
  const off = dayOff(semester.data, today)
  const week = semester.data?.todayWeek ?? classes[0]?.week ?? null
  const settingsProblem = settings.data?.fromAnotherSemester
    ? t('today.groupFromAnotherSemester')
    : settings.data?.noLongerOffered
      ? t('today.groupNoLongerOffered')
      : null

  const summary = !hasGroup
    ? null
    : classes.length > 0
      ? [
          classes.length === 1
            ? t('today.oneClass')
            : t('today.classes', { count: classes.length }),
          week ? t('timetable.week', { week }) : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : off?.kind === 'holiday'
        ? t('today.nonTeachingDay')
        : off?.kind === 'break'
          ? t('today.break')
          : noClasses
            ? t('today.noClassesShort')
            : null

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      settings.refetch(),
      semester.refetch(),
      hasGroup && timetable.refetch(),
      deadlines.refetch(),
      manualDeadlines.refetch(),
      me.refetch(),
    ])
    setRefreshing(false)
  }

  const nextClass = sortClasses(upcoming.data?.occurrences ?? [])[0]
  // Where the next class is: its room and, when known, its building and floor.
  const nextPlace = nextClass
    ? [nextClass.room, locationText(nextClass.roomLocation)].filter(Boolean).join(', ')
    : ''
  const nextLine = nextClass
    ? nextPlace
      ? t('today.nextAt', {
          day: format.date(campusNoon(nextClass.date)),
          time: format.time(campusInstant(nextClass.date, nextClass.startsAt)),
          subject: nextClass.subject,
          place: nextPlace,
        })
      : t('today.next', {
          day: format.date(campusNoon(nextClass.date)),
          time: format.time(campusInstant(nextClass.date, nextClass.startsAt)),
          subject: nextClass.subject,
        })
    : null
  // The classes going on now, or else the next ones today (all that start then: parallel subgroups
  // or an optional class): where the student is heading. Those show where they are.
  const next = classes.find((occurrence) => classTiming(occurrence, now) !== 'past') ?? null
  const heading = (occurrence: Occurrence) =>
    classTiming(occurrence, now) === 'now' ||
    (next !== null &&
      classTiming(occurrence, now) !== 'past' &&
      occurrence.date === next.date &&
      occurrence.startsAt === next.startsAt)

  let body
  if (settings.isPending) {
    body = <LoadingState />
  } else if (settings.isError && !settings.data) {
    body = <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
  } else if (!hasGroup) {
    body = (
      <EmptyState title={t('today.noGroup')} about={t('today.noGroupAbout')}>
        <Button label={t('today.chooseGroup')} onPress={() => router.push('/setup')} />
      </EmptyState>
    )
  } else if (timetable.isPending) {
    body = <LoadingState />
  } else if (timetable.isError && !timetable.data) {
    body = <ErrorState error={timetable.error} onRetry={() => void timetable.refetch()} />
  } else if (classes.length === 0) {
    const about =
      off?.kind === 'holiday'
        ? t('today.holidayAbout', { reason: text.calendarName(off.reason) })
        : off?.kind === 'break'
          ? off.resumesOn
            ? t('today.breakAbout', { date: format.date(campusNoon(off.resumesOn)) })
            : null
          : isWeekend(today)
            ? t('today.weekend')
            : null
    body = (
      <EmptyState
        title={
          off?.kind === 'break' && off.name ? text.calendarName(off.name) : t('today.noClasses')
        }
        about={[about, nextLine].filter(Boolean).join(' ')}
      />
    )
  } else {
    body = (
      <View style={styles.list}>
        {timetable.isError ? <Text style={styles.stale}>{t('states.refreshFailed')}</Text> : null}
        {classes.map((occurrence) => (
          <ClassRow
            key={classKey(occurrence)}
            occurrence={occurrence}
            timing={classTiming(occurrence, now)}
            location={heading(occurrence) ? locationText(occurrence.roomLocation) : null}
            onPress={() => setSelected(occurrence)}
          />
        ))}
      </View>
    )
  }

  // Only the notes that mean something to a student: the sheet's legends and footnotes are left out.
  const notes = hasGroup ? meaningfulNotes(timetable.data?.notes ?? []) : []

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={color.inkMuted}
            colors={[color.accent]}
            progressBackgroundColor={color.raised}
          />
        }
      >
        <TabHeader title={t('today.title')} />
        <View style={styles.dateRow}>
          <Pill label={t('timetable.today')} accent />
          <Text style={styles.weekday}>{format.weekday(day)}</Text>
          <Text style={styles.date}>{format.dayMonth(day)}</Text>
          {summary ? <Text style={styles.summary}>{summary}</Text> : null}
        </View>

        {settingsProblem ? (
          <View style={styles.warning}>
            <Text style={styles.warningText}>{settingsProblem}</Text>
            <Button label={t('today.pickGroupAgain')} onPress={() => router.push('/setup')} />
          </View>
        ) : null}

        {body}

        <UptNudge />
        <DueSoon
          campusVirtual={deadlines}
          manual={manualDeadlines}
          uptLinked={me.data?.uptLinked}
          today={today}
          now={now.getTime()}
          onOpen={openDeadline}
        />

        {notes.length > 0 ? (
          <View style={styles.notes}>
            <Text style={styles.notesHeading}>{t('today.notes')}</Text>
            {notes.map((note) => (
              <Text key={note} style={styles.note}>
                {note}
              </Text>
            ))}
          </View>
        ) : null}
      </ScrollView>
      <ClassSheet occurrence={selected} onClose={() => setSelected(null)} />
      <DeadlineSheet deadline={selectedDeadline} onClose={() => setSelectedDeadline(null)} />
      <ManualDeadlineSheet deadline={selectedManual} onClose={() => setSelectedManualId(null)} />
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xxl,
    gap: space.lg,
  },
  dateRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  weekday: { ...type.label, color: color.ink },
  date: { ...type.bodySmall, color: color.inkSoft },
  summary: { ...type.caption, color: color.inkMuted, marginLeft: 'auto' },
  list: { gap: space.md },
  stale: { ...type.caption, color: color.warn },
  warning: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.warn,
    backgroundColor: color.raised,
  },
  warningText: { ...type.bodySmall, color: color.ink },
  notes: { gap: space.sm },
  notesHeading: { ...type.label, color: color.inkSoft },
  note: { ...type.bodySmall, color: color.inkMuted },
})
