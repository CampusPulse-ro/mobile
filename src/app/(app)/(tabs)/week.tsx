import AsyncStorage from '@react-native-async-storage/async-storage'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AccessibilityInfo, RefreshControl, StyleSheet, View } from 'react-native'
import Animated, {
  interpolate,
  useAnimatedRef,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AccountButton } from '@/components/Avatar'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { EmptyState } from '@/components/EmptyState'
import { Pager } from '@/components/Pager'
import { SavedNotice } from '@/components/SavedNotice'
import { Segmented } from '@/components/Segmented'
import { Skeleton, useSkeletonGate } from '@/components/Skeleton'
import { Waiting } from '@/components/Waiting'
import { BAR, LargeTitle, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { haptic } from '@/design/haptics'
import { fade, springs } from '@/design/motion'
import { Bell } from '@/notifications/Bell'
import { addDays, isWeekend, mondayOf } from '@/shared/timetable/dates'
import {
  classesOn,
  dayOffOf,
  gridHours,
  semesterSpan,
  shortOf,
  toClasses,
  weekOf,
  type Cls,
} from '@/shared/timetable/model'
import { RevealClip } from '@/tabs/RevealClip'
import { useTabReselect } from '@/tabs/reselect'
import { tabTransition, useTabTransition } from '@/tabs/transition'
import { color, radius, space } from '@/theme'
import { useMyTimetable, useSemester, useSettings } from '@/timetable'
import { ClassSheet } from '@/timetable/ClassSheet'
import { SetupPrompt } from '@/timetable/SetupPrompt'
import { TimeMoved } from '@/timetable/TimeMoved'
import { WeekAgenda } from '@/timetable/WeekAgenda'
import { useCampusNow, useClassLabel, useSubjectLooks, useTimetableText } from '@/timetable/hooks'
import { HOUR, WeekGrid, type GridText } from '@/timetable/WeekGrid'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TALKBACK_AGENDA = 'campuspulse.week.talkbackAgenda'
/** A semester with its breaks and exams: how far the coming one's weeks go. */
const SEMESTER_DAYS = 20 * 7

/**
 * The week (prototype D, on a phone): a calendar or an agenda. Agenda sits to the right, so Week →
 * Agenda brings it in from the right (Sebastian's note 3); never a swipe, because a horizontal
 * swipe always means another week. ‹ › and a swipe step the weeks within the semester, and on into
 * the coming one once its timetable is there; "This week" comes back. A cell or row opens the class sheet. With TalkBack on, the first visit opens in
 * Agenda, the readable path, and says so once.
 */
export default function WeekScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const params = useLocalSearchParams<{ week?: string; view?: string; class?: string }>()
  const insets = useSafeAreaInsets()
  const text = useTimetableText()
  const label = useClassLabel()
  const now = useCampusNow()
  const settings = useSettings()
  const semester = useSemester()
  const bar = useAppBarScroll()
  const scroll = useAnimatedRef<Animated.ScrollView>()
  useTabReselect('week', () => scroll.current?.scrollTo({ y: 0, animated: true }))
  const reduced = useReducedMotion()
  const [titleBottom, setTitleBottom] = useState(0)
  const [talkbackNote, setTalkbackNote] = useState(false)
  const group = settings.data?.studyGroup ?? null

  // On a weekend the useful week is the coming one.
  const thisWeek = mondayOf(isWeekend(now.date) ? addDays(now.date, 2) : now.date)
  const asked = params.week && DATE.test(params.week) ? mondayOf(params.week) : null
  const monday = asked ?? thisWeek
  const span = semester.data ? semesterSpan(semester.data) : null
  const offset = Math.round((Date.parse(monday) - Date.parse(thisWeek)) / (7 * 86_400_000))
  // This week always has its place: between two semesters (the exams) it is in neither.
  const weeksTo = (date: string) =>
    Math.round((Date.parse(mondayOf(date)) - Date.parse(thisWeek)) / (7 * 86_400_000))
  const minOffset = span ? Math.min(0, weeksTo(span.from)) : -52
  // On into the coming semester once its timetable is there: what was picked for it shows.
  const coming = settings.data?.nextSemester ?? null
  const lastDay = [span?.to ?? '', coming ? addDays(coming.startsOn, SEMESTER_DAYS) : '']
    .sort()
    .at(-1)!
  const maxOffset = span ? Math.max(0, weeksTo(lastDay)) : 52
  const view = params.view === 'agenda' ? 'agenda' : 'grid'
  const mondayAt = (i: number) => addDays(thisWeek, i * 7)

  // The shown week and its neighbours, for the pager.
  const timetable = useMyTimetable(addDays(monday, -7), addDays(monday, 13), {
    enabled: group !== null,
  })
  const classes = useMemo(() => toClasses(timetable.data?.occurrences ?? []), [timetable.data])
  const looks = useSubjectLooks(classes)
  const transition = useTabTransition()

  // Today ↔ Week: which week this tab shows (the transition runs when Today's day is in it).
  useEffect(() => {
    tabTransition.setWeek(view === 'grid' ? monday : null)
  }, [monday, view])

  // Today → Week, besides the calendar growing out of today's column (RevealClip): this screen is
  // see-through meanwhile, so Today fades out under it; the title takes the place of Today's
  // (they sit in the same spot) and the Week/Agenda control fades in after it. Week → Today runs it
  // backwards. Any other way here (another tab, a link) shows it all at once.
  const ownTransition =
    transition != null && (transition.to === 'week' || transition.from === 'week')
  const [focused, setFocused] = useState(false)
  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, []),
  )
  const intro = useSharedValue(1)
  const introFor = useRef(0)
  useEffect(() => {
    if (!transition || introFor.current === transition.id) return
    introFor.current = transition.id
    if (reduced) return
    if (transition.to === 'week') {
      intro.set(0)
      intro.set(withSpring(1, springs.effectsDefault))
    } else if (transition.from === 'week') {
      intro.set(withSpring(0, springs.effectsDefault))
    }
  }, [transition, reduced, intro])
  useFocusEffect(
    useCallback(() => {
      if (tabTransition.get()?.to !== 'week') intro.set(1)
    }, [intro]),
  )
  const titleStyle = useAnimatedStyle(() => ({ opacity: intro.get() }))
  const controlStyle = useAnimatedStyle(() => ({
    opacity: interpolate(intro.get(), [0.35, 1], [0, 1], 'clamp'),
    transform: [{ translateY: interpolate(intro.get(), [0.35, 1], [8, 0], 'clamp') }],
  }))

  // TalkBack's first visit opens in Agenda (Google Calendar does the same), said once. On focus,
  // not mount: the tab renders in the background before its first visit (and `setParams` acts on
  // the shown route).
  useFocusEffect(
    useCallback(() => {
      void (async () => {
        if (params.view) return
        const reader = await AccessibilityInfo.isScreenReaderEnabled()
        if (!reader) return
        const done = await AsyncStorage.getItem(TALKBACK_AGENDA)
        if (done) return
        await AsyncStorage.setItem(TALKBACK_AGENDA, '1')
        setTalkbackNote(true)
        router.setParams({ view: 'agenda' })
      })()
    }, [params.view, router]),
  )

  const goWeek = (i: number) => {
    const next = Math.min(maxOffset, Math.max(minOffset, i))
    if (next === 0 && offset !== 0) haptic('selection')
    router.setParams({ week: next === 0 ? undefined : mondayAt(next) })
  }
  const setView = (next: 'grid' | 'agenda') =>
    router.setParams({ view: next === 'agenda' ? 'agenda' : undefined })

  // Week ↔ Agenda: a two-view strip, Agenda on the right.
  const [width, setWidth] = useState(0)
  const strip = useSharedValue(view === 'agenda' ? 1 : 0)
  useEffect(() => {
    const to = view === 'agenda' ? 1 : 0
    strip.set(reduced ? withTiming(to, fade) : withSpring(to, springs.spatialDefault))
  }, [view, reduced, strip])
  const gridStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -strip.get() * width }],
    opacity: reduced ? 1 - strip.get() : 1,
  }))
  const agendaStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - strip.get()) * width }],
    opacity: reduced ? strip.get() : 1,
  }))

  const openKey = params.class ?? null
  const openClass = openKey ? (classes.find((c) => c.key === openKey) ?? null) : null
  const open = (c: Cls) => router.setParams({ class: c.key })

  const daysOf = (m: string) => {
    const weekend = [5, 6].map((i) => addDays(m, i))
    return [
      ...[0, 1, 2, 3, 4].map((i) => addDays(m, i)),
      ...weekend.filter((d) => classesOn(classes, d).length > 0),
    ]
  }
  const gridText: GridText = {
    weekdayShort: text.weekdayShort,
    dayNumber: (d) => String(Number(d.slice(8))),
    dayLabel: (d) =>
      d === now.date ? `${text.longDate(d)}, ${t('time.today')}` : text.longDate(d),
    kindShort: (c) => text.kindShort(c.o.kinds[0]),
    noRoom: t('timetable.noRoom'),
    dayOffName: (d) => {
      const off = dayOffOf(semester.data, d)
      return off?.name ? text.calendarName(off.name) : off ? t('timetable.break') : null
    },
    cellLabel: (c) => label(c, now, true),
  }
  const hours = gridHours(classes)
  const gridHeight = ((hours.to - hours.from) / 60) * HOUR + 16

  const weekNumber = weekOf(semester.data, monday)
  const off = dayOffOf(semester.data, monday)
  const days = daysOf(monday)
  const range = text.dateRange(days[0], days[days.length - 1])
  // Neither teaching nor a break it knows: "This week", or the week's own days.
  const named = weekNumber
    ? t('week.title', { week: weekNumber })
    : off?.name
      ? text.calendarName(off.name)
      : coming && addDays(monday, 6) >= coming.startsOn
        ? t('setup.semester', { number: coming.number })
        : offset === 0
          ? t('week.thisWeek')
          : null
  const title = named ?? range
  const subtitle = offset === 0 ? t('week.rangeThisWeek', { range }) : named ? range : undefined

  const [refreshing, setRefreshing] = useState(false)
  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      settings.refetch(),
      semester.refetch(),
      group ? timetable.refetch() : null,
    ]).catch(() => undefined)
    setRefreshing(false)
  }

  const loading = !settings.data || (group !== null && timetable.isPending && !timetable.data)
  const skeleton = useSkeletonGate(loading && !settings.isError)

  // In a break (at its end, for a week that begins with classes): when they start again.
  const pause = dayOffOf(semester.data, days[days.length - 1])
  const resumes = group && pause?.kind === 'break' ? pause.resumesOn : null
  const backOn = resumes
    ? {
        date: resumes,
        weeks: Math.round(
          (Date.parse(mondayOf(resumes)) - Date.parse(thisWeek)) / (7 * 86_400_000),
        ),
      }
    : null

  let body
  if ((settings.isError && !settings.data) || (timetable.isError && !timetable.data)) {
    body = (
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
            onPress={() => void refresh()}
          />
        }
      >
        {t('timetable.loadFailed')}
      </Banner>
    )
  } else if (loading) {
    body = skeleton ? (
      <Waiting own label={t('states.loading')}>
        <Skeleton style={styles.skeleton} />
      </Waiting>
    ) : (
      <View style={styles.skeleton} />
    )
  } else if (!group) {
    body = (
      <EmptyState icon="calendarViewWeek" shape="softBurst" title={t('week.noGroupTitle')}>
        {t('week.noGroupBody')}
      </EmptyState>
    )
  } else {
    body = (
      <View style={styles.views} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <SavedNotice own query={timetable} />
        {/* Only the shown view is in TalkBack's reach (the other waits off screen). */}
        <Animated.View
          style={[view === 'grid' ? null : styles.behind, gridStyle]}
          importantForAccessibility={view === 'grid' ? 'auto' : 'no-hide-descendants'}
          accessibilityElementsHidden={view !== 'grid'}
        >
          <RevealClip height={gridHeight + 56}>
            <Pager
              index={offset}
              onIndexChange={goWeek}
              min={minOffset}
              max={maxOffset}
              style={{ height: gridHeight + 56 }}
              accessibilityLabels={{ next: t('week.next'), previous: t('week.previous') }}
              renderPage={(i) => (
                <View>
                  <WeekGrid
                    days={daysOf(mondayAt(i))}
                    classes={classes}
                    looks={looks}
                    semester={semester.data}
                    now={now}
                    text={gridText}
                    onOpen={open}
                    register={
                      i === offset
                        ? (key, v) => tabTransition.register(`week:${key}`, v)
                        : undefined
                    }
                  />
                </View>
              )}
            />
          </RevealClip>
        </Animated.View>
        <Animated.View
          style={[view === 'agenda' ? null : styles.behind, agendaStyle]}
          importantForAccessibility={view === 'agenda' ? 'auto' : 'no-hide-descendants'}
          accessibilityElementsHidden={view !== 'agenda'}
        >
          <Pager
            index={offset}
            onIndexChange={goWeek}
            min={minOffset}
            max={maxOffset}
            autoHeight
            accessibilityLabels={{ next: t('week.next'), previous: t('week.previous') }}
            renderPage={(i) => (
              <WeekAgenda
                days={daysOf(mondayAt(i))}
                classes={classes}
                looks={looks}
                semester={semester.data}
                now={now}
                onOpen={open}
              />
            )}
          />
        </Animated.View>
      </View>
    )
  }

  return (
    <View style={[styles.screen, focused && !ownTransition ? styles.opaque : null]}>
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
        <Animated.View style={titleStyle}>
          <LargeTitle
            title={title}
            subtitle={subtitle}
            onBottom={setTitleBottom}
            below={
              offset !== 0 ? (
                <View style={styles.back}>
                  <Chip
                    kind="assist"
                    icon="today"
                    label={t('week.backToThisWeek')}
                    onPress={() => goWeek(0)}
                  />
                </View>
              ) : null
            }
          />
        </Animated.View>
        <View style={styles.body}>
          {talkbackNote ? (
            <Banner
              tone="info"
              onDismiss={() => setTalkbackNote(false)}
              dismissLabel={t('week.dismiss')}
            >
              {t('week.talkbackAgenda')}
            </Banner>
          ) : null}
          {backOn !== null && offset < backOn.weeks ? (
            <Banner
              icon="weekend"
              action={
                <Button
                  variant="text"
                  label={t('week.goThere')}
                  onPress={() => goWeek(backOn.weeks)}
                />
              }
            >
              {t('today.breakAbout', { date: text.longDate(backOn.date) })}
            </Banner>
          ) : null}
          {group ? (
            <Animated.View style={controlStyle}>
              <Segmented
                label={t('week.view')}
                value={view}
                onChange={setView}
                options={[
                  { value: 'grid', label: t('week.calendar'), icon: 'calendarViewWeek' },
                  { value: 'agenda', label: t('week.agenda'), icon: 'viewAgenda' },
                ]}
              />
            </Animated.View>
          ) : null}
          {group && settings.data ? (
            <SetupPrompt settings={settings.data} from={monday} to={addDays(monday, 6)} />
          ) : null}
          <TimeMoved subjects={timetable.pickTimeAgain} />
          {body}
        </View>
      </Animated.ScrollView>
      <TopAppBar
        large
        title={title}
        scrollY={bar.scrollY}
        titleBottom={titleBottom}
        actions={
          <>
            <IconButton
              icon="chevronLeft"
              label={t('week.previous')}
              onPress={() => goWeek(offset - 1)}
              disabled={offset <= minOffset}
            />
            <IconButton
              icon="chevronRight"
              label={t('week.next')}
              onPress={() => goWeek(offset + 1)}
              disabled={offset >= maxOffset}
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
        onClose={() => router.setParams({ class: undefined })}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  // See-through during Today ↔ Week (Today fades under it); the calendar's window is opaque.
  screen: { flex: 1 },
  opaque: { backgroundColor: color.surface },
  body: { paddingHorizontal: space.md, gap: space.md },
  back: { flexDirection: 'row', marginTop: space.md },
  views: { overflow: 'hidden' },
  // The view not shown waits beside the shown one, out of the layout (the shown one sizes the strip).
  behind: { position: 'absolute', top: 0, left: 0, right: 0 },
  skeleton: { height: 560, borderRadius: radius.md },
})
