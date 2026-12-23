import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, interpolate } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAssignmentText } from '@/activity/text'
import { LoadFailed } from '@/components/LoadFailed'
import { Banner } from '@/components/Banner'
import { IconButton } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { EmptyState } from '@/components/EmptyState'
import { Icon } from '@/components/Icon'
import { List, ListItem } from '@/components/List'
import { MenuButton, type MenuItem } from '@/components/Menu'
import { SavedNotice } from '@/components/SavedNotice'
import { openLink } from '@/components/openLink'
import { Segmented } from '@/components/Segmented'
import { Sheet } from '@/components/Sheet'
import { Skeleton } from '@/components/Skeleton'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { BAR, LargeTitle, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { Waiting } from '@/components/Waiting'
import {
  recordVisit,
  useConnected,
  useContents,
  useCourse,
  useCourseList,
  useGrades,
  useSetSectionPart,
  type Contents,
  type Part,
  type Section,
  type StaffMember,
} from '@/courses/api'
import { CourseIdContext } from '@/courses/context'
import { filesOf, RemoveSavedDialog, SaveCourseDialog, SaveProgress } from '@/courses/CourseFiles'
import { refreshSignups, useOpenSignups } from '@/choice/signups'
import { useCourseFacts } from '@/courses/facts'
import { useDueLabel } from '@/i18n/due'
import { useNow } from '@/timetable/classes'
import { CourseFocusProvider, type FocusTarget } from '@/courses/focus'
import { GradesView } from '@/courses/Grades'
import {
  allSections,
  blocksByPart,
  leavesOf,
  partCounts,
  RETAG_PARTS,
  useCourseMeta,
} from '@/courses/model'
import { SectionBlock, usePartLabel } from '@/courses/Sections'
import { PersonSheet, StaffChips } from '@/courses/Staff'
import { startSaving, useSaveJob } from '@/files/saveJobs'
import { removeSavedOf, savedOf, useFilesVersion, useSavedIds } from '@/files/store'
import { useLandingFade } from '@/flight/FlightHost'
import { useFlightScreen } from '@/flight/useFlightScreen'
import { refreshAnnouncements } from '@/forums/api'
import { useSeen } from '@/notifications/useSeen'
import { CourseAnnouncements } from '@/forums/entries'
import { color, radius, space, type } from '@/theme'

type View_ = 'content' | 'grades'

/**
 * A course's page, in D (the web's `CoursePage` at phone size), inside the Courses tab: its name,
 * its code in words, the staff (a sheet each), Up next, then Content or Grades. Content in parts
 * mode has chips (All, Course, Lab…; they stay under the bar once the title has scrolled away),
 * every section folding, and a long press on a section's heading says what it is (only for this
 * student, with Undo). The visit is recorded when the student leaves, so what's new stays marked
 * while they look.
 */
/**
 * Where to go once the contents are on screen (a search result): `section` (its name, as on the
 * web) or `at` (an item's cmid), or its Grades (`view`, a grade's notification); `n` makes each trip
 * new, so the same result goes there again.
 */
type Place = { section?: string; at?: string; view?: string; n?: string }

/** Names of new things shown in Up next before "and N more" (the web's). */
const NEW_NAMES = 3

export default function CourseScreen() {
  const params = useLocalSearchParams<{ courseId: string } & Place>()
  const courseId = Number(params.courseId)
  return Number.isInteger(courseId) && courseId > 0 ? (
    <CoursePage
      key={courseId}
      courseId={courseId}
      place={{ section: params.section, at: params.at, view: params.view, n: params.n }}
    />
  ) : null
}

function CoursePage({ courseId, place }: { courseId: number; place: Place }) {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const snackbar = useSnackbar()
  const bar = useAppBarScroll()
  // Only the shared value goes into worklets (the scroll handler can't be copied there).
  const scrollY = bar.scrollY
  const flight = useFlightScreen(`course-${courseId}`, color.surfaceContainer)
  const landing = useLandingFade()
  const meta = useCourseMeta()
  const text = useAssignmentText()
  const partLabel = usePartLabel()
  const facts = useCourseFacts()
  const dueLabel = useDueLabel()
  const now = useNow().getTime()
  const { connected, ended } = useConnected()
  const list = useCourseList({ enabled: connected })
  const detail = useCourse(courseId, { enabled: connected })
  const contents = useContents(courseId, { enabled: connected })
  const [view, setView] = useState<View_>('content')
  const [cameBy, setCameBy] = useState<string | undefined>(undefined)
  if (place.n !== cameBy) {
    setCameBy(place.n)
    if (place.view === 'grades') setView('grades')
  }
  useSeen(view === 'grades' ? `grades:${courseId}` : null)
  const grades = useGrades(courseId, { enabled: connected && view === 'grades' })
  const [part, setPart] = useState<Part | 'all'>('all')
  const [person, setPerson] = useState<StaffMember | null>(null)
  const [retagging, setRetagging] = useState<Section | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [titleBottom, setTitleBottom] = useState(0)
  const [chipsY, setChipsY] = useState(0)
  const [chipsHeight, setChipsHeight] = useState(0)
  const setSectionPart = useSetSectionPart(courseId)
  const page = useRef<Animated.ScrollView>(null)
  const frame = useRef<View>(null)

  // The visit counts when the student leaves: what's new stays marked while they look.
  useEffect(() => () => void recordVisit(courseId), [courseId])

  const summary = list.data?.groups.flatMap((g) => g.courses).find((c) => c.id === courseId)
  const course = detail.data
  const name = course?.fullName ?? summary?.fullName ?? ''
  const code = course?.code ?? summary?.code
  const subtitle = code ? meta(code, course?.shortName ?? summary?.shortName ?? '') : undefined
  const data = contents.data
  const parts = data && data.mode === 'parts' ? partCounts(data) : []
  const fresh = data
    ? data.sections.flatMap((s) => leavesOf(s.items)).filter((item) => item.isNew)
    : []
  const signups = useOpenSignups(courseId, { enabled: connected })
  const next = summary ? facts.nextClass(summary) : null
  const due = facts.nextDue(courseId)
  const cvUrl = course?.cvUrl ?? summary?.cvUrl ?? ''

  // Its files on the phone: saving them all for offline, and removing them.
  const files = filesOf(data)
  const savedIds = useSavedIds()
  const unsaved = files.filter((f) => !savedIds.has(f.fileId))
  const savedHere = savedOf(courseId, useFilesVersion())
  const job = useSaveJob(courseId)
  const [asking, setAsking] = useState<'save' | 'remove' | null>(null)
  const menu: MenuItem[] = []
  if (cvUrl)
    menu.push({ icon: 'openInNew', label: t('course.openOnCv'), onPress: () => openLink(cvUrl) })
  if (connected && (unsaved.length > 0 || job?.running))
    menu.push({
      icon: 'cloudDownload',
      label: t('course.files.save'),
      onPress: () => setAsking('save'),
      disabled: job?.running === true,
    })
  if (savedHere.count > 0)
    menu.push({
      icon: 'delete',
      label: t('course.files.remove', { size: text.size(savedHere.bytes) }),
      onPress: () => setAsking('remove'),
    })

  // A search result: All and Content (once per trip), the sections holding it open, then there.
  const at = Number(place.at)
  const target: FocusTarget | null =
    Number.isInteger(at) && at > 0
      ? { kind: 'item', cmid: at }
      : place.section && data
        ? (() => {
            const section = allSections(data.sections).find((s) => s.name === place.section)
            return section ? { kind: 'section', id: section.id } : null
          })()
        : null
  const trip = target ? `${place.at ?? ''}|${place.section ?? ''}|${place.n ?? ''}` : ''
  const [tripTaken, setTripTaken] = useState('')
  if (trip && trip !== tripTaken) {
    setTripTaken(trip)
    setPart('all')
    setView('content')
  }
  const went = useRef('')
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(settle.current), [])
  const goTo = (view: View, flash: () => void) => {
    if (went.current === trip) return
    // After the last layout change (sections opening, Up next arriving), centre it below the bar
    // and the chips, then flash it.
    clearTimeout(settle.current)
    settle.current = setTimeout(() => {
      const scroller = page.current
      if (!scroller || !frame.current) return
      went.current = trip
      // The page's own frame: it ends above the navigation bar.
      frame.current.measureInWindow((_sx, pageY, _sw, pageHeight) => {
        view.measureInWindow((_x, y, _w, height) => {
          const top = Math.max(pageY, insets.top + BAR + (parts.length > 1 ? chipsHeight : 0))
          const want = top + Math.max(space.lg, (pageY + pageHeight - top - height) / 2)
          scroller.scrollTo({ y: Math.max(0, scrollY.get() + y - want), animated: true })
          settle.current = setTimeout(flash, 300)
        })
      })
    }, 350)
  }

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      detail.refetch(),
      contents.refetch(),
      refreshAnnouncements(),
      connected ? refreshSignups() : null,
      view === 'grades' ? grades.refetch() : null,
    ]).catch(() => undefined)
    setRefreshing(false)
  }

  const retag = (section: Section, to: Part | null) => {
    const before = contents.data
    setRetagging(null)
    setSectionPart.mutate(
      { sectionId: section.id, part: to },
      {
        onSuccess: () =>
          snackbar(t('course.section.movedTo', { part: partLabel(to ?? 'other') }), {
            label: t('deadlines.undo'),
            onPress: () => (before ? setSectionPart.mutate({ before }) : undefined),
          }),
        onError: () => snackbar(t('course.section.retagFailed')),
      },
    )
  }

  // The part chips stay under the bar once they would scroll away under it.
  const stuck = useAnimatedStyle(() => {
    const y = scrollY.get()
    const at = chipsY - BAR - insets.top
    return { opacity: chipsY > 0 ? interpolate(y, [at - 1, at], [0, 1], 'clamp') : 0 }
  })

  const pick = (next: Part | 'all') => {
    setPart(next)
    // The new part starts at its top: back to the chips when they have scrolled away.
    const at = chipsY - BAR - insets.top
    if (chipsY > 0 && scrollY.get() > at) page.current?.scrollTo({ y: at, animated: false })
  }
  const chips = <PartChips parts={parts} value={part} onChange={pick} />

  let body
  if (!connected && !ended) {
    body = (
      <Banner tone="info" icon="linkOff" title={t('activity.notConnected')}>
        {t('courses.connectAbout')}
      </Banner>
    )
  } else if (view === 'grades') {
    body = (
      <>
        <SavedNotice query={grades} />
        <GradesView
          grades={grades.data}
          pending={grades.isPending}
          failed={grades.isError}
          onRetry={() => void grades.refetch()}
        />
      </>
    )
  } else if (!data && contents.isPending) {
    body = (
      <Waiting label={t('course.loading')} style={styles.skeleton}>
        <Skeleton style={styles.skTitle} />
        <Skeleton style={styles.skRow} />
        <Skeleton style={styles.skRow} />
        <Skeleton style={styles.skRow} />
      </Waiting>
    )
  } else if (!data && contents.isError) {
    body = <LoadFailed onRetry={() => void contents.refetch()} />
  } else if (data && data.sections.every((s) => s.items.length === 0 && !s.summaryHtml)) {
    body = (
      <EmptyState icon="menuBook" title={t('course.emptyTitle')}>
        {t('course.empty')}
      </EmptyState>
    )
  } else if (data) {
    body = (
      <>
        <SavedNotice query={contents} />
        <ContentView
          contents={data}
          part={part}
          onRetag={data.mode === 'parts' ? setRetagging : undefined}
        />
      </>
    )
  }

  return (
    <View ref={frame} collapsable={false} style={styles.screen}>
      <Animated.View style={[styles.screen, landing]}>
        <Animated.ScrollView
          ref={page}
          onScroll={bar.onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={[styles.content, { paddingTop: insets.top + BAR }]}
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
          <LargeTitle title={name} subtitle={subtitle} onBottom={setTitleBottom} />
          {course ? <StaffChips staff={course.staff} onOpen={setPerson} /> : null}
          <View style={styles.list}>
            {next || due || signups.length > 0 || fresh.length > 0 ? (
              <View style={styles.upNext}>
                <Text style={[type.labelL, styles.primary]} accessibilityRole="header">
                  {t('course.upNext')}
                </Text>
                <List>
                  {next ? (
                    <ListItem
                      icon="science"
                      headline={facts.classLine(next)}
                      accessibilityRole="none"
                    />
                  ) : null}
                  {signups.map((signup) => (
                    <ListItem
                      key={signup.cmid}
                      icon="ballot"
                      headline={
                        signup.closesAt
                          ? t('upNext.signupCloses', {
                              name: signup.name,
                              when: dueLabel(Date.parse(signup.closesAt), now),
                            })
                          : t('upNext.signup', { name: signup.name })
                      }
                      chevron
                      onPress={() =>
                        router.push({
                          pathname: '/activity/[cmid]',
                          params: { cmid: String(signup.cmid) },
                        })
                      }
                    />
                  ))}
                  {due ? (
                    <ListItem
                      icon="assignment"
                      headline={facts.dueLine(due)}
                      chevron
                      onPress={() =>
                        due.source === 'cv' && due.deadline.cmid !== null
                          ? router.push({
                              pathname: '/activity/[cmid]',
                              params: { cmid: String(due.deadline.cmid) },
                            })
                          : undefined
                      }
                    />
                  ) : null}
                  {fresh.length > 0 ? (
                    <ListItem
                      icon="notificationsActive"
                      headline={t('course.newCount', { count: fresh.length })}
                      supporting={[
                        fresh
                          .slice(0, NEW_NAMES)
                          .map((item) => item.name)
                          .join(', '),
                        fresh.length > NEW_NAMES
                          ? t('upNext.andMore', { count: fresh.length - NEW_NAMES })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      // To the first of them on the page, as a search result does.
                      onPress={() =>
                        router.setParams({
                          at: String(fresh[0].cmid),
                          section: undefined,
                          view: undefined,
                          n: String(Date.now()),
                        })
                      }
                    />
                  ) : null}
                </List>
              </View>
            ) : null}
            <CourseAnnouncements courseId={courseId} />
            <SaveProgress courseId={courseId} />
            <Segmented
              label={t('course.view.label')}
              value={view}
              onChange={setView}
              options={[
                { value: 'content', label: t('course.view.content') },
                { value: 'grades', label: t('course.view.grades') },
              ]}
            />
          </View>
          {view === 'content' && parts.length > 1 ? (
            <View
              onLayout={(e) => {
                setChipsY(e.nativeEvent.layout.y)
                setChipsHeight(e.nativeEvent.layout.height)
              }}
            >
              {chips}
            </View>
          ) : null}
          <View style={styles.list}>
            {view === 'content' && data?.mode === 'parts' && part === 'all' ? (
              <Text style={[type.bodyS, styles.muted, styles.mode]}>{t('course.mode.parts')}</Text>
            ) : null}
            <CourseIdContext.Provider value={courseId}>
              <CourseFocusProvider value={{ target, trip, onTarget: goTo }}>
                {body}
              </CourseFocusProvider>
            </CourseIdContext.Provider>
          </View>
        </Animated.ScrollView>
      </Animated.View>
      {view === 'content' && parts.length > 1 ? (
        <Animated.View
          pointerEvents="box-none"
          style={[styles.stuck, { top: insets.top + BAR }, stuck]}
        >
          {chips}
        </Animated.View>
      ) : null}
      <TopAppBar
        title={name}
        scrollY={bar.scrollY}
        large
        titleBottom={titleBottom}
        onBack={() => void flight.close()}
        backLabel={t('nav.back')}
        actions={
          menu.length > 1 ? (
            <MenuButton label={t('course.more')} items={menu} />
          ) : cvUrl ? (
            <IconButton
              icon="openInNew"
              label={t('course.openOnCv')}
              onPress={() => openLink(cvUrl)}
            />
          ) : undefined
        }
      />
      <SaveCourseDialog
        open={asking === 'save'}
        count={unsaved.length}
        size={unsaved.reduce((n, f) => n + (f.size ?? 0), 0)}
        onClose={() => setAsking(null)}
        onSave={() => {
          setAsking(null)
          startSaving(courseId, unsaved, code?.code ?? course?.shortName ?? name)
        }}
      />
      <RemoveSavedDialog
        open={asking === 'remove'}
        count={savedHere.count}
        name={name}
        onClose={() => setAsking(null)}
        onRemove={() => {
          setAsking(null)
          removeSavedOf(courseId)
          snackbar(t('storage.removed'))
        }}
      />
      <PersonSheet member={person} courseName={name} onClose={() => setPerson(null)} />
      <Sheet
        open={retagging !== null}
        onClose={() => setRetagging(null)}
        closeLabel={t('common.close')}
      >
        <View style={styles.retag}>
          <Text accessibilityRole="header" style={[type.titleL, styles.ink]}>
            {t('course.section.isA')}
          </Text>
          {retagging ? <Text style={[type.bodyM, styles.muted]}>{retagging.name}</Text> : null}
          <List>
            {RETAG_PARTS.map((p) => (
              <ListItem
                key={p}
                headline={partLabel(p)}
                selected={retagging?.part === p}
                trailing={
                  retagging?.part === p ? <Icon name="check" color={color.primary} /> : undefined
                }
                onPress={() => retagging && retag(retagging, p)}
              />
            ))}
          </List>
        </View>
      </Sheet>
    </View>
  )
}

/**
 * The part chips (All, then each part with its count), a radio group; the chosen one scrolls into
 * view (`spatialDefault` is the native scroll here).
 */
function PartChips({
  parts,
  value,
  onChange,
}: {
  parts: { part: Part; count: number }[]
  value: Part | 'all'
  onChange: (part: Part | 'all') => void
}) {
  const { t } = useTranslation()
  const partLabel = usePartLabel()
  const row = useRef<ScrollView>(null)
  const xs = useRef(new Map<string, number>())
  useEffect(() => {
    const x = xs.current.get(value)
    if (x !== undefined) row.current?.scrollTo({ x: Math.max(0, x - space.xl), animated: true })
  }, [value])
  return (
    <ScrollView
      ref={row}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('course.parts.label')}
        style={styles.chipRow}
      >
        {[{ part: 'all' as const, count: 0 }, ...parts].map((p) => (
          <View key={p.part} onLayout={(e) => xs.current.set(p.part, e.nativeEvent.layout.x)}>
            <Chip
              kind="filter"
              selected={value === p.part}
              label={p.part === 'all' ? partLabel('all') : `${partLabel(p.part)} ${p.count}`}
              accessibilityLabel={
                p.part === 'all'
                  ? partLabel('all')
                  : `${partLabel(p.part)}, ${t('course.parts.items', { count: p.count })}`
              }
              onPress={() => onChange(p.part)}
            />
          </View>
        ))}
      </View>
    </ScrollView>
  )
}

/** All sections in the teacher's order, or one part's blocks. */
function ContentView({
  contents,
  part,
  onRetag,
}: {
  contents: Contents
  part: Part | 'all'
  onRetag?: (section: Section) => void
}) {
  const { t } = useTranslation()
  if (part === 'all' || contents.mode !== 'parts') {
    return (
      <View style={styles.sections}>
        {contents.sections.map((section, index) => (
          <SectionBlock
            key={section.id}
            section={section}
            items={section.items}
            startOpen={index < 3 || section.isNew}
            onRetag={section.number > 0 ? onRetag : undefined}
          />
        ))}
      </View>
    )
  }
  const blocks = blocksByPart(contents).get(part) ?? []
  return (
    <View style={styles.sections}>
      {blocks.map((block) => (
        <SectionBlock
          key={`${block.section.id}-${block.part}`}
          section={block.section}
          items={block.items}
          moved={block.moved}
          title={
            block.moved
              ? t(`course.section.itemsOf.${part}`, { section: block.section.name })
              : undefined
          }
          onRetag={block.section.number > 0 && !block.moved ? onRetag : undefined}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingBottom: space.xxl, gap: space.md },
  list: { paddingHorizontal: space.lg, gap: space.md },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  primary: { color: color.primary, fontFamily: 'RobotoFlex-SemiBold' },
  mode: { paddingHorizontal: 4 },
  upNext: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainerLow,
  },
  chips: { paddingHorizontal: space.lg, paddingVertical: space.sm },
  chipRow: { flexDirection: 'row', gap: space.sm },
  stuck: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: color.surfaceContainer,
  },
  sections: { gap: space.sm },
  retag: { gap: space.md, paddingHorizontal: space.xl, paddingBottom: space.xl },
  skeleton: { gap: space.sm },
  skTitle: { height: 24, width: 160, borderRadius: 8 },
  skRow: { height: 64, borderRadius: radius.lg },
})
