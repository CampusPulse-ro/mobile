import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native'
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useMe } from '@/auth/account'
import { UptNudge } from '@/auth/UptNudge'
import { AccountButton } from '@/components/Avatar'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { Icon } from '@/components/Icon'
import { List } from '@/components/List'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { BAR, LargeTitle, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { useCourseList, useConnected, type CourseGroup, type CourseSummary } from '@/courses/api'
import { CourseRow } from '@/courses/CourseRow'
import { useCourseFacts } from '@/courses/facts'
import { academicYear } from '@/courses/model'
import { CourseSearch } from '@/courses/Search'
import { useCampusVirtual } from '@/campusVirtual/useCampusVirtual'
import { ConnectProblemSheet } from '@/campusVirtual/ConnectProblemSheet'
import { refreshAnnouncements } from '@/forums/api'
import { AnnouncementsLink } from '@/forums/entries'
import { useDateTimeFormat } from '@/i18n/format'
import { useTabReselect } from '@/tabs/reselect'
import { color, radius, space, type } from '@/theme'

/** Faculty courses shown before "Show all". */
const FACULTY_FIRST = 3

/**
 * Courses, in D (the web's `CoursesPage` at phone size): this semester's courses with what each
 * wants next, then the other semester, other years, faculty and administration and past years,
 * folded where the web folds them (remembered on this phone). Search covers everything; a row
 * opens its course page, which grows out of it.
 */
export default function CoursesScreen() {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const bar = useAppBarScroll()
  const me = useMe()
  const linked = me.data?.uptLinked === true
  const { status, connected } = useConnected()
  const list = useCourseList({ enabled: connected })
  const campusVirtual = useCampusVirtual()
  const [titleBottom, setTitleBottom] = useState(0)
  const [searching, setSearching] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const scroll = useRef<Animated.ScrollView>(null)
  useTabReselect('courses', () => scroll.current?.scrollTo({ y: 0, animated: true }))

  const data = connected ? list.data : undefined
  const subtitle = data
    ? data.studentYear !== null
      ? t('courses.subtitle', {
          year: data.studentYear,
          semester: data.semester,
          academicYear: academicYear(data.academicYear),
        })
      : t('courses.subtitleNoYear', {
          semester: data.semester,
          academicYear: academicYear(data.academicYear),
        })
    : undefined

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      status.refetch(),
      connected ? list.refetch() : null,
      me.refetch(),
      refreshAnnouncements(),
    ]).catch(() => undefined)
    setRefreshing(false)
  }

  let body: ReactNode
  const state = campusVirtual.state.status
  if (me.data && !linked) {
    body = <UptNudge />
  } else if (state === 'disconnected' || state === 'expired') {
    body = (
      <Banner
        tone={state === 'expired' ? 'warning' : 'info'}
        icon={state === 'expired' ? 'cloudOff' : 'linkOff'}
        title={state === 'expired' ? t('activity.expired') : t('activity.notConnected')}
        action={
          <Button
            label={state === 'expired' ? t('activity.connectAgain') : t('activity.connect')}
            variant="text"
            onPress={() => void campusVirtual.connect()}
          />
        }
      >
        {t('courses.connectAbout')}
      </Banner>
    )
  } else if (!data && (status.isPending || list.isPending)) {
    body = <ListSkeleton label={t('courses.loading')} />
  } else if (!data && list.isError) {
    body = (
      <Banner
        tone="error"
        title={t('activity.loadFailed')}
        action={
          <Button label={t('activity.retry')} variant="text" onPress={() => void list.refetch()} />
        }
      >
        {t('activity.loadFailedAbout')}
      </Banner>
    )
  } else if (data && data.groups.every((group) => group.courses.length === 0)) {
    body = (
      <EmptyState icon="menuBook" shape="cookie9" title={t('courses.empty.title')}>
        {t('courses.empty.body')}
      </EmptyState>
    )
  } else if (data) {
    body = (
      <>
        {list.isError ? (
          <Banner
            tone="warning"
            action={
              <Button
                label={t('activity.retry')}
                variant="text"
                onPress={() => void list.refetch()}
              />
            }
          >
            {t('activity.refreshFailed')}
          </Banner>
        ) : null}
        <Groups groups={data.groups} />
      </>
    )
  }

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        ref={scroll}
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
        <LargeTitle title={t('courses.title')} subtitle={subtitle} onBottom={setTitleBottom} />
        <View style={styles.list}>
          {data ? (
            <Pressable
              accessibilityRole="search"
              accessibilityLabel={t('courses.search.label')}
              onPress={() => setSearching(true)}
              style={({ pressed }) => [styles.searchBar, pressed && styles.pressed]}
            >
              <Icon name="search" color={color.onSurfaceVariant} />
              <Text style={[type.bodyL, styles.muted]} numberOfLines={1}>
                {t('courses.search.placeholder')}
              </Text>
            </Pressable>
          ) : null}
          {data ? <AnnouncementsLink /> : null}
          {body}
        </View>
      </Animated.ScrollView>
      <TopAppBar
        large
        title={t('courses.title')}
        scrollY={bar.scrollY}
        titleBottom={titleBottom}
        actions={
          <>
            {data ? (
              <IconButton
                icon="search"
                label={t('courses.search.label')}
                onPress={() => setSearching(true)}
              />
            ) : null}
            <AccountButton />
          </>
        }
      />
      <CourseSearch open={searching} onClose={() => setSearching(false)} />
      <ConnectProblemSheet
        problem={campusVirtual.problem}
        onClose={campusVirtual.clearProblem}
        onConnect={() => void campusVirtual.connect()}
      />
    </View>
  )
}

function Groups({ groups }: { groups: CourseGroup[] }) {
  const { t } = useTranslation()
  const facts = useCourseFacts()
  const semesterTitle = useSemesterTitle()
  const yourYear = groups.filter((group) => group.kind === 'yourYear')
  const others = groups.filter((group) => group.kind === 'otherYear')
  const faculty = groups.filter((group) => group.kind === 'faculty').flatMap((g) => g.courses)
  const past = groups.filter((group) => group.kind === 'past')
  const format = useDateTimeFormat()

  return (
    <>
      {yourYear.length > 0 ? (
        <View>
          <GroupHeading>{t('courses.group.year', { year: yourYear[0].year })}</GroupHeading>
          {yourYear.map((group) =>
            group.semesterState === 'current' ? (
              <View key={`s${group.semester}`} style={styles.group}>
                <SubTitle>{t('courses.group.thisSemester')}</SubTitle>
                <List>
                  {group.courses.map((course) => (
                    <CourseRow key={course.id} course={course} facts={facts} />
                  ))}
                </List>
              </View>
            ) : (
              <Collapsible
                key={`s${group.semester}`}
                id={`sem-${group.semester}`}
                title={semesterTitle(group)}
              >
                <List>
                  {group.courses.map((course) => (
                    <CourseRow
                      key={course.id}
                      course={course}
                      facts={facts}
                      quiet
                      note={
                        group.semesterState === 'upcoming' && course.startDate
                          ? t('courses.row.startsOn', {
                              date: format.custom(Date.parse(course.startDate), {
                                day: 'numeric',
                                month: 'long',
                              }),
                            })
                          : undefined
                      }
                    />
                  ))}
                </List>
              </Collapsible>
            ),
          )}
        </View>
      ) : null}
      {others.map((group) => (
        <View key={`y${group.year}`} style={styles.group}>
          <GroupHeading>
            {group.year !== null
              ? t('courses.group.year', { year: group.year })
              : t('courses.group.otherYears')}
          </GroupHeading>
          <Text style={[type.bodyM, styles.muted, styles.groupNote]}>
            {t('courses.group.otherYear', { count: group.courses.length })}
          </Text>
          <List>
            {group.courses.map((course) => (
              <CourseRow key={course.id} course={course} facts={facts} />
            ))}
          </List>
        </View>
      ))}
      {faculty.length > 0 ? (
        <Collapsible id="faculty" title={t('courses.group.faculty')} heading>
          <FacultyList courses={faculty} facts={facts} />
        </Collapsible>
      ) : null}
      {past.length > 0 ? (
        <Collapsible id="past" title={t('courses.group.past')} heading>
          <List>
            {past.flatMap((group) =>
              group.courses.map((course) => (
                <CourseRow
                  key={course.id}
                  course={course}
                  facts={facts}
                  quiet
                  note={group.academicYear ? academicYear(group.academicYear) : undefined}
                />
              )),
            )}
          </List>
        </Collapsible>
      ) : null}
    </>
  )
}

/** "Semester 2, starts 1 March" (or "Earlier this year"). */
function useSemesterTitle() {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  return (group: CourseGroup): string => {
    if (group.semesterState === 'earlier') return t('courses.group.earlier')
    const now = Date.now()
    const starts = group.courses
      .map((course) => (course.startDate ? Date.parse(course.startDate) : NaN))
      .filter((at) => !Number.isNaN(at) && at > now)
      .sort((a, b) => a - b)[0]
    return starts
      ? t('courses.group.semesterStarts', {
          semester: group.semester,
          date: format.custom(starts, { day: 'numeric', month: 'long' }),
        })
      : t('courses.group.semester', { semester: group.semester })
  }
}

function GroupHeading({ children }: { children: string }) {
  return (
    <Text style={[type.titleL, styles.ink, styles.groupHeading]} accessibilityRole="header">
      {children}
    </Text>
  )
}

function SubTitle({ children }: { children: string }) {
  return (
    <Text style={[type.labelL, styles.subTitle]} accessibilityRole="header">
      {children}
    </Text>
  )
}

/** A group that opens and closes in place, remembered on this phone. */
function Collapsible({
  id,
  title,
  heading = false,
  children,
}: {
  id: string
  title: string
  heading?: boolean
  children: ReactNode
}) {
  const key = `campuspulse.coursesOpen.${id}`
  const [open, setOpen] = useState(false)
  useEffect(() => {
    void AsyncStorage.getItem(key)
      .then((saved) => {
        if (saved === '1') setOpen(true)
      })
      .catch(() => undefined)
  }, [key])
  const toggle = () => {
    setOpen(!open)
    void AsyncStorage.setItem(key, open ? '0' : '1').catch(() => undefined)
  }
  return (
    <Animated.View layout={LinearTransition} style={styles.group}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={toggle}
        style={({ pressed }) => [styles.fold, pressed && styles.pressed]}
      >
        <Text
          style={[
            heading ? type.titleL : type.labelL,
            heading ? styles.ink : styles.subTitleText,
            styles.flex,
          ]}
          accessibilityRole="header"
        >
          {title}
        </Text>
        <View style={open ? styles.flip : undefined}>
          <Icon name="keyboardArrowDown" color={color.onSurfaceVariant} />
        </View>
      </Pressable>
      {open ? (
        <Animated.View entering={FadeIn} exiting={FadeOut}>
          {children}
        </Animated.View>
      ) : null}
    </Animated.View>
  )
}

/** Faculty and administration: the first three, then the rest behind Show all. */
function FacultyList({
  courses,
  facts,
}: {
  courses: CourseSummary[]
  facts: ReturnType<typeof useCourseFacts>
}) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const shown = all ? courses : courses.slice(0, FACULTY_FIRST)
  return (
    <>
      <List>
        {shown.map((course) => (
          <CourseRow
            key={course.id}
            course={course}
            facts={facts}
            quiet
            note={t('courses.row.facultyPage')}
          />
        ))}
      </List>
      {!all && courses.length > FACULTY_FIRST ? (
        <View style={styles.start}>
          <Button
            label={t('courses.showAll', { count: courses.length })}
            variant="text"
            onPress={() => setAll(true)}
          />
        </View>
      ) : null}
    </>
  )
}

function ListSkeleton({ label }: { label: string }) {
  return (
    <View style={styles.skeleton} accessible accessibilityLabel={label}>
      <Skeleton style={styles.skTitle} />
      <Skeleton style={[styles.skRow, styles.skFirst]} />
      <Skeleton style={styles.skRow} />
      <Skeleton style={styles.skRow} />
      <Skeleton style={[styles.skRow, styles.skLast]} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingBottom: space.xxl },
  list: { paddingHorizontal: space.lg, gap: space.md },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  flex: { flex: 1 },
  start: { flexDirection: 'row' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    minHeight: 56,
    paddingHorizontal: space.lg,
    borderRadius: radius.full,
    backgroundColor: color.surfaceContainerHigh,
  },
  pressed: { opacity: 0.8 },
  group: { gap: space.sm },
  groupHeading: { paddingTop: space.xl, paddingHorizontal: 4 },
  groupNote: { paddingHorizontal: 4 },
  subTitle: {
    color: color.primary,
    fontFamily: 'RobotoFlex-SemiBold',
    paddingTop: space.sm,
    paddingHorizontal: 4,
  },
  subTitleText: { color: color.primary, fontFamily: 'RobotoFlex-SemiBold' },
  fold: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    paddingTop: space.md,
    paddingHorizontal: 4,
  },
  flip: { transform: [{ rotate: '180deg' }] },
  skeleton: { gap: 2, paddingTop: space.lg },
  skTitle: { height: 20, width: 128, borderRadius: 8, marginBottom: space.sm },
  skRow: { height: 72, borderRadius: radius.xs },
  skFirst: { borderTopLeftRadius: radius.lgInc, borderTopRightRadius: radius.lgInc },
  skLast: { borderBottomLeftRadius: radius.lgInc, borderBottomRightRadius: radius.lgInc },
})
