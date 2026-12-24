import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedRef, LinearTransition } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useOnline } from '@/api/online'
import { useMe } from '@/auth'
import { UptNudge } from '@/auth/UptNudge'
import { AccountButton } from '@/components/Avatar'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { Icon } from '@/components/Icon'
import { Pager } from '@/components/Pager'
import { useDateTimeFormat } from '@/i18n/format'
import { useSavedWhen } from '@/i18n/savedWhen'
import { ShapeBadge } from '@/components/Shape'
import { Skeleton, useSkeletonGate } from '@/components/Skeleton'
import { BAR, LargeTitle, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { Waiting } from '@/components/Waiting'
import { DueSoon, useDeadlines, useManualDeadlines } from '@/deadlines'
import { refreshAnnouncements } from '@/forums/api'
import { NewestAnnouncement } from '@/forums/entries'
import { haptic } from '@/design/haptics'
import { springs } from '@/design/motion'
import { Bell } from '@/notifications/Bell'
import { addDays, hhmm, isWeekend, mondayOf, stepWeekday } from '@/shared/timetable/dates'
import {
  breaksOf,
  classesOn,
  dayOffOf,
  isOutside,
  dayStateOf,
  nextClassFrom,
  shortOf,
  toClasses,
  weekOf,
  type Cls,
  type Now,
  type SubjectLook,
} from '@/shared/timetable/model'
import { useTabReselect } from '@/tabs/reselect'
import { tabTransition } from '@/tabs/transition'
import { color, radius, space, type } from '@/theme'
import {
  meaningfulNotes,
  useMyTimetable,
  useSemester,
  useSettings,
  type MyTimetable,
  type Semester,
} from '@/timetable'
import { ClassRow } from '@/timetable/ClassRow'
import { ClassSheet } from '@/timetable/ClassSheet'
import { DayCard } from '@/timetable/DayCard'
import { useCampusClock, useSubjectLooks, useTimetableText } from '@/timetable/hooks'
import { SetupPrompt } from '@/timetable/SetupPrompt'
import { TimeMoved } from '@/timetable/TimeMoved'

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** The teaching day `offset` steps from `from` (weekends skipped), and back. */
function dayAt(from: string, offset: number): string {
  let d = from
  for (let i = 0; i < Math.abs(offset); i++) d = stepWeekday(d, offset > 0 ? 1 : -1)
  return d
}
function offsetOf(from: string, to: string): number {
  if (to === from) return 0
  const forward = to > from
  let d = from
  let n = 0
  while (d !== to && n < 400) {
    d = stepWeekday(d, forward ? 1 : -1)
    n++
    if ((forward && d > to) || (!forward && d < to)) break
  }
  return forward ? n : -n
}

/**
 * Today (prototype D, on a phone): the date in a large app bar, a card that says what the day is
 * doing now, the day's classes with the free time between them, and what's due soon. Swipe the
 * day (or ‹ ›) for the next and previous teaching days; "Back to today" returns. A class opens its
 * sheet (`?class=` keeps it linkable, from a class reminder too).
 */
export default function TodayScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const params = useLocalSearchParams<{ day?: string; class?: string }>()
  const insets = useSafeAreaInsets()
  const text = useTimetableText()
  const { now } = useCampusClock()
  const settings = useSettings()
  const semester = useSemester()
  const me = useMe()
  const bar = useAppBarScroll()
  const scroll = useAnimatedRef<Animated.ScrollView>()
  const [titleBottom, setTitleBottom] = useState(0)

  const asked = params.day && DATE.test(params.day) ? params.day : null
  const day = asked ?? now.date
  const isToday = day === now.date
  const group = settings.data?.studyGroup ?? null
  const from = [mondayOf(day), mondayOf(now.date)].sort()[0]
  const to = [addDays(day, 6), addDays(now.date, 21)].sort().at(-1) ?? day
  const timetable = useMyTimetable(from, to, { enabled: group !== null })
  const classes = useMemo(() => toClasses(timetable.data?.occurrences ?? []), [timetable.data])
  const looks = useSubjectLooks(classes)

  // The day Week becomes a column of (Today → Week).
  useEffect(() => {
    tabTransition.setToday(day)
  }, [day])

  const go = (date: string) => {
    if (date === now.date && day !== now.date) haptic('selection')
    router.setParams({ day: date === now.date ? undefined : date })
  }
  // Today tapped again: back to the top, and back to today from another day.
  useTabReselect('index', () => {
    scroll.current?.scrollTo({ y: 0, animated: true })
    if (!isToday) go(now.date)
  })

  // The class sheet: linkable, and closed by Back.
  const openKey = params.class ?? null
  const openClass = openKey ? (classes.find((c) => c.key === openKey) ?? null) : null
  const open = (c: Cls) => router.setParams({ class: c.key })
  const close = () => router.setParams({ class: undefined })

  // Deadlines (Campus Virtual's and the student's own): their own states.
  const deadlines = useDeadlines()
  const manual = useManualDeadlines()

  const [refreshing, setRefreshing] = useState(false)
  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      settings.refetch(),
      semester.refetch(),
      group ? timetable.refetch() : null,
      deadlines.refetch(),
      manual.refetch(),
      me.refetch(),
      refreshAnnouncements(),
    ]).catch(() => undefined)
    setRefreshing(false)
  }

  const week = weekOf(semester.data, day)
  const weeks = semester.data?.weeks.length ?? 0
  const subtitle = isToday
    ? week
      ? t('today.todayWeek', { week, weeks })
      : t('nav.today')
    : week
      ? t('today.week', { week, weeks })
      : undefined
  const notes = group ? meaningfulNotes(timetable.data?.notes ?? []) : []
  const index = offsetOf(now.date, day)

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        ref={scroll}
        onScroll={bar.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: insets.top + BAR, paddingBottom: space.xxl }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            progressViewOffset={insets.top + BAR}
            colors={[color.onPrimaryContainer]}
            progressBackgroundColor={color.primaryContainer}
          />
        }
      >
        <LargeTitle
          title={text.longDate(day)}
          subtitle={subtitle}
          onBottom={setTitleBottom}
          below={
            !isToday ? (
              <View style={styles.back}>
                <Chip
                  kind="assist"
                  icon="today"
                  label={t('today.backToToday')}
                  onPress={() => go(now.date)}
                />
              </View>
            ) : null
          }
        />
        <View style={styles.body}>
          {isToday ? <UptNudge /> : null}
          {settings.data?.studyGroup ? (
            <SetupPrompt settings={settings.data} from={day} to={day} />
          ) : null}
          <TimeMoved subjects={timetable.pickTimeAgain} />
          <DayPages
            index={index}
            onIndexChange={(i) => go(dayAt(now.date, i))}
            render={(i) => (
              <DayBody
                shown={i === index}
                day={dayAt(now.date, i)}
                now={now}
                semester={semester.data}
                classes={classes}
                looks={looks}
                timetable={timetable}
                settingsReady={settings.data !== undefined}
                settingsFailed={settings.isError && !settings.data}
                hasGroup={group !== null}
                onRetry={() => {
                  void settings.refetch()
                  void timetable.refetch()
                }}
                onOpen={open}
                settings={settings.data}
              />
            )}
          />
          {isToday ? <DueSoon uptLinked={me.data?.uptLinked} /> : null}
          {isToday ? <NewestAnnouncement /> : null}
          {notes.length > 0 ? (
            <View style={styles.notes}>
              <Text style={[type.labelL, styles.primary]} accessibilityRole="header">
                {t('today.notes')}
              </Text>
              {notes.map((note) => (
                <Text key={note} style={[type.bodyM, styles.muted]}>
                  {note}
                </Text>
              ))}
            </View>
          ) : null}
          {timetable.data ? <LoadedLine timetable={timetable} day={day} /> : null}
        </View>
      </Animated.ScrollView>
      <TopAppBar
        large
        title={text.shortDate(day)}
        scrollY={bar.scrollY}
        titleBottom={titleBottom}
        actions={
          <>
            <IconButton
              icon="chevronLeft"
              label={t('today.previousDay')}
              onPress={() => go(stepWeekday(day, -1))}
            />
            <IconButton
              icon="chevronRight"
              label={t('today.nextDay')}
              onPress={() => go(stepWeekday(day, 1))}
            />
            <Bell />
            <AccountButton />
          </>
        }
      />
      <ClassSheet
        c={openClass}
        now={now}
        look={openClass ? looks.get(shortOf(openClass.o)) : undefined}
        semester={semester.data}
        onClose={close}
      />
    </View>
  )
}

/** The day content as a pager: swipe for the next or previous teaching day. */
function DayPages({
  index,
  onIndexChange,
  render,
}: {
  index: number
  onIndexChange: (index: number) => void
  render: (index: number) => ReactNode
}) {
  const { t } = useTranslation()
  return (
    <Pager
      index={index}
      onIndexChange={onIndexChange}
      renderPage={render}
      autoHeight
      accessibilityLabels={{ next: t('today.nextDay'), previous: t('today.previousDay') }}
    />
  )
}

function DayBody({
  shown,
  day,
  now,
  semester,
  classes,
  looks,
  timetable,
  settingsReady,
  settingsFailed,
  hasGroup,
  onRetry,
  onOpen,
  settings,
}: {
  /** The page on screen (not a neighbour): its list is what Week's transition starts from. */
  shown: boolean
  day: string
  now: Now
  semester: Semester | null | undefined
  classes: Cls[]
  looks: Map<string, SubjectLook>
  timetable: MyTimetable
  settingsReady: boolean
  settingsFailed: boolean
  hasGroup: boolean
  onRetry: () => void
  onOpen: (c: Cls) => void
  settings: ReturnType<typeof useSettings>['data']
}) {
  const { t } = useTranslation()
  const loading = !settingsReady || (hasGroup && timetable.isPending && !timetable.data)
  const skeleton = useSkeletonGate(loading && !settingsFailed)
  if (settingsFailed || (timetable.isError && !timetable.data)) {
    return (
      <Banner
        tone="error"
        alert
        action={
          <Button
            variant="text"
            size="sm"
            icon="refresh"
            label={t('timetable.retry')}
            loading={timetable.isFetching}
            onPress={onRetry}
          />
        }
      >
        {t('timetable.loadFailed')}
      </Banner>
    )
  }
  if (loading) return skeleton ? <DaySkeleton /> : <View style={styles.placeholder} />
  if (settings && !settings.studyGroup)
    return <SetupPrompt settings={settings} from={day} to={day} />
  if (semester === null) return <NoSemester />

  const isToday = day === now.date
  const dayClasses = classesOn(classes, day)
  return (
    <View style={styles.day}>
      {isToday ? (
        <DayCard state={dayStateOf(classes, semester, now)} now={now} onOpen={(c) => onOpen(c)} />
      ) : (
        <OtherDaySummary day={day} now={now} semester={semester} classes={classes} />
      )}
      {dayClasses.length > 0 ? (
        <DayClasses
          shown={shown}
          day={day}
          now={now}
          classes={dayClasses}
          looks={looks}
          onOpen={onOpen}
        />
      ) : null}
    </View>
  )
}

/** The day's classes: earlier ones folded away, the rest in runs with the free time between. */
function DayClasses({
  shown,
  day,
  now,
  classes,
  looks,
  onOpen,
}: {
  shown: boolean
  day: string
  now: Now
  classes: Cls[]
  looks: Map<string, SubjectLook>
  onOpen: (c: Cls) => void
}) {
  const { t } = useTranslation()
  const isToday = day === now.date
  const [showEarlier, setShowEarlier] = useState(false)
  const past = isToday ? classes.filter((c) => c.end <= now.minutes) : []
  const rest = classes.filter((c) => !past.includes(c))
  const breaks = breaksOf(classes).filter((b) => !isToday || b.to > now.minutes)
  const runs: { classes: Cls[]; breakBefore: (typeof breaks)[number] | null }[] = []
  for (const c of rest) {
    const gap = breaks.find((b) => b.before.key === c.key) ?? null
    if (runs.length === 0 || gap)
      runs.push({ classes: [c], breakBefore: runs.length === 0 ? null : gap })
    else runs[runs.length - 1].classes.push(c)
  }
  return (
    <View>
      <View style={styles.section}>
        <Text style={[type.labelL, styles.primary, styles.semibold]} accessibilityRole="header">
          {isToday ? t('today.classesToday') : t('today.classes')}
        </Text>
        <Text style={[type.bodyS, styles.muted]}>
          {t('timetable.fromTo', {
            from: hhmm(classes[0].start),
            to: hhmm(Math.max(...classes.map((c) => c.end))),
          })}
        </Text>
      </View>
      <View
        ref={shown ? (view) => tabTransition.register('today:list', view) : undefined}
        collapsable={false}
        style={styles.runs}
      >
        {past.length > 0 ? (
          <Animated.View
            layout={LinearTransition.springify()
              .stiffness(springs.spatialDefault.stiffness ?? 380)
              .damping(springs.spatialDefault.damping ?? 31)}
            style={styles.list}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: showEarlier }}
              onPress={() => setShowEarlier((v) => !v)}
              style={[styles.earlier, !showEarlier && styles.earlierAlone]}
            >
              <Icon name="history" color={color.onSurfaceVariant} />
              <Text style={[type.bodyL, styles.muted, styles.flex]}>
                {past.length === classes.length
                  ? t('today.earlierAllDone', { count: past.length })
                  : t('today.earlier', { count: past.length })}
              </Text>
              <View style={showEarlier ? styles.flipped : undefined}>
                <Icon name="keyboardArrowDown" color={color.onSurfaceVariant} />
              </View>
            </Pressable>
            {showEarlier
              ? past.map((c, i) => (
                  <ClassRow
                    key={c.key}
                    c={c}
                    now={now}
                    look={looks.get(shortOf(c.o))}
                    onOpen={onOpen}
                    last={i === past.length - 1}
                  />
                ))
              : null}
          </Animated.View>
        ) : null}
        {runs.map((run) => (
          <View key={run.classes[0].key}>
            {run.breakBefore ? (
              <BreakRow from={run.breakBefore.from} to={run.breakBefore.to} />
            ) : null}
            <View style={styles.list}>
              {run.classes.map((c, i) => (
                <ClassRow
                  key={c.key}
                  c={c}
                  now={now}
                  look={looks.get(shortOf(c.o))}
                  onOpen={onOpen}
                  first={i === 0}
                  last={i === run.classes.length - 1}
                />
              ))}
            </View>
          </View>
        ))}
      </View>
    </View>
  )
}

/** Thirty minutes or more between two classes, as its own quiet row. */
function BreakRow({ from, to }: { from: number; to: number }) {
  const { t } = useTranslation()
  const text = useTimetableText()
  return (
    <View style={styles.breakRow} accessible>
      <Icon name="localCafe" color={color.onSurfaceVariant} />
      <Text style={[type.bodyL, styles.ink, styles.flex]}>
        {t('today.free', { duration: text.duration(to - from) })}
        <Text
          style={styles.muted}
        >{`, ${t('timetable.fromTo', { from: hhmm(from), to: hhmm(to) })}`}</Text>
      </Text>
    </View>
  )
}

/** Another day than today, in one line: how many classes and the first, or why there are none. */
function OtherDaySummary({
  day,
  now,
  semester,
  classes,
}: {
  day: string
  now: Now
  semester: Semester | null | undefined
  classes: Cls[]
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const dayClasses = classesOn(classes, day)
  const off = dayOffOf(semester, day)
  let line: string
  if (dayClasses.length) {
    const first = dayClasses[0]
    line = t('today.otherDay', {
      count: dayClasses.length,
      time: hhmm(first.start),
      place: text.place(first.o.room),
    })
  } else {
    const next = nextClassFrom(classes, addDays(day, 1), 0)
    // A free day of a week with classes is one, also in the coming semester.
    const hasClasses = classes.some((c) => mondayOf(c.date) === mondayOf(day))
    const why = off?.name
      ? t('today.offNoClasses', { name: text.calendarName(off.name) })
      : isOutside(semester, day) && !hasClasses
        ? t('today.outsideNoClasses')
        : isWeekend(day)
          ? t('today.weekendNoClasses')
          : `${t('timetable.noClasses')}.`
    line = next
      ? t('today.offNext', {
          why,
          when: text.relativeDay(next.date, now.date),
          time: hhmm(next.start),
          short: shortOf(next.o),
          place: text.place(next.o.room),
        })
      : why
  }
  return (
    <View style={styles.summary} accessible>
      <ShapeBadge
        shape={dayClasses.length ? 'cookie12' : 'clover4'}
        size={56}
        fill={color.secondaryContainer}
      >
        <Icon
          name={dayClasses.length ? 'event' : off ? 'celebration' : 'eventAvailable'}
          color={color.onSecondaryContainer}
        />
      </ShapeBadge>
      <Text style={[type.bodyL, styles.ink, styles.flex]}>{line}</Text>
    </View>
  )
}

/**
 * "Faculty timetable as loaded on 3 October": how old the faculty's file is that CampusPulse has, not
 * when the app last asked. When this is the phone's copy, also from when that is.
 */
function LoadedLine({ timetable, day }: { timetable: MyTimetable; day: string }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const savedWhen = useSavedWhen()
  const online = useOnline()
  const when = savedWhen(timetable.dataUpdatedAt)
  const loaded = timetable.importedAt(day)
  const line = !loaded
    ? t('today.updated', { when })
    : [
        t('today.loadedOn', { date: format.dayMonth(Date.parse(loaded)) }),
        !online
          ? t('saved.offline', { when })
          : timetable.isError
            ? t('saved.unreachable', { when })
            : null,
      ]
        .filter(Boolean)
        .join(' ')
  return (
    <View style={styles.updated}>
      <Icon name="history" size={16} color={color.onSurfaceVariant} />
      <Text style={[type.bodyS, styles.muted, styles.flex]}>{line}</Text>
    </View>
  )
}

function DaySkeleton() {
  const { t } = useTranslation()
  return (
    <Waiting own label={t('today.loading')} style={styles.skeleton}>
      <Skeleton style={styles.skeletonCard} />
      <Skeleton style={[styles.skeletonRow, styles.first]} />
      <Skeleton style={styles.skeletonRow} />
      <Skeleton style={[styles.skeletonRow, styles.last]} />
    </Waiting>
  )
}

function NoSemester() {
  const { t } = useTranslation()
  return (
    <View style={styles.noSemester}>
      <ShapeBadge shape="clover4" size={56} fill={color.secondaryContainer}>
        <Icon name="eventAvailable" color={color.onSecondaryContainer} />
      </ShapeBadge>
      <Text style={[type.titleL, styles.ink]}>{t('timetable.noSemesterTitle')}</Text>
      <Text style={[type.bodyM, styles.muted]}>{t('timetable.noSemesterBody')}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  body: { paddingHorizontal: space.lg, gap: space.lg },
  back: { flexDirection: 'row', marginTop: space.md },
  day: { gap: space.sm },
  section: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingTop: space.lg,
    paddingBottom: space.sm,
    paddingHorizontal: space.xs,
  },
  runs: { gap: space.xs },
  list: { gap: 2 },
  earlier: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 56,
    paddingHorizontal: 16,
    backgroundColor: color.surfaceContainerLow,
    borderTopLeftRadius: radius.lgInc,
    borderTopRightRadius: radius.lgInc,
    borderBottomLeftRadius: radius.xs,
    borderBottomRightRadius: radius.xs,
  },
  earlierAlone: { borderBottomLeftRadius: radius.lgInc, borderBottomRightRadius: radius.lgInc },
  flipped: { transform: [{ rotate: '180deg' }] },
  breakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 48,
    paddingHorizontal: 16,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderRadius: radius.xl,
    backgroundColor: color.surfaceContainer,
    padding: 20,
  },
  notes: { gap: space.sm, paddingHorizontal: space.xs },
  updated: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.xs,
  },
  skeleton: { gap: 2 },
  skeletonCard: { height: 288, borderRadius: radius.xlInc, marginBottom: space.xl },
  skeletonRow: { height: 72, borderRadius: radius.xs },
  first: { borderTopLeftRadius: radius.lgInc, borderTopRightRadius: radius.lgInc },
  last: { borderBottomLeftRadius: radius.lgInc, borderBottomRightRadius: radius.lgInc },
  noSemester: {
    gap: 12,
    borderRadius: radius.xlInc,
    backgroundColor: color.surfaceContainer,
    padding: 24,
  },
  placeholder: { height: 288 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  primary: { color: color.primary },
  semibold: { fontFamily: 'RobotoFlex-SemiBold' },
  flex: { flex: 1 },
})
