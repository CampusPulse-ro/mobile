import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, Share, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { GradeCard } from '@/activity/assign/Feedback'
import { AssignmentView } from '@/activity/AssignmentView'
import { useCourseLook } from '@/activity/course'
import { moodleText } from '@/activity/html'
import {
  CompletionRow,
  CvOnlyCard,
  Description,
  DueLine,
  useKindLabel,
  WhenList,
} from '@/activity/parts'
import { useActivityInfo } from '@/activity/useActivityInfo'
import { ApiError } from '@/api/client'
import { useMe } from '@/auth/account'
import { ConnectProblemSheet } from '@/campusVirtual/ConnectProblemSheet'
import { AttendanceView } from '@/attendance/AttendanceView'
import { ChoiceView } from '@/choice/ChoiceView'
import { useCampusVirtual } from '@/campusVirtual/useCampusVirtual'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { KeyboardScroll } from '@/components/KeyboardScroll'
import { SavedNotice } from '@/components/SavedNotice'
import { openLink } from '@/components/openLink'
import { SubjectAvatar } from '@/components/Shape'
import { Skeleton } from '@/components/Skeleton'
import { Waiting } from '@/components/Waiting'
import { Text } from '@/components/Text'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { campusVirtualUrl } from '@/config'
import { useLandingFade } from '@/flight/FlightHost'
import { useFlightScreen } from '@/flight/useFlightScreen'
import { DatabaseView } from '@/database/DatabaseView'
import { FeedbackView } from '@/feedback/FeedbackView'
import { ForumView } from '@/forums/ForumView'
import { QuestionnaireView } from '@/questionnaire/QuestionnaireView'
import { QuizView } from '@/quiz/QuizView'
import { color, space, type } from '@/theme'
import { useNow } from '@/timetable/classes'

/** Kinds whose own part says how old its copy is; for the others the frame does. */
const SAYS_ITSELF = new Set([
  'assign',
  'forum',
  'quiz',
  'choice',
  'choicegroup',
  'questionnaire',
  'feedback',
  'attendance',
  'data',
])

/** A positive whole number from a route param, or null. */
function idParam(value: string | string[] | undefined): number | null {
  const number = typeof value === 'string' ? Number(value) : NaN
  return Number.isInteger(number) && number > 0 ? number : null
}

/**
 * Any Campus Virtual activity, by its course module id (`/activity/<cmid>`, also
 * `campuspulse://activity/<cmid>`): the phone's frame of the web's "one view, three frames". The
 * bar names the course and the kind, with Share and Open on Campus Virtual; the body is the
 * kind's: an assignment with its submission and hand-in, other kinds what CampusPulse can show and
 * the way to Campus Virtual. Its dates and, where Campus Virtual tracks it, whether it's done.
 * Everything is read through CampusPulse's API; offline, the last copy shows.
 */
export default function ActivityScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const params = useLocalSearchParams<{ cmid: string }>()
  const cmid = idParam(params.cmid)
  const info = useActivityInfo(cmid)
  const campusVirtual = useCampusVirtual()
  const me = useMe()
  const kind = useKindLabel()
  const look = useCourseLook(info.course)
  const now = useNow().getTime()
  const insets = useSafeAreaInsets()
  const bar = useAppBarScroll()
  const flight = useFlightScreen(`activity-${cmid ?? 0}`, color.surfaceContainer)
  const body = useLandingFade()
  const [refreshing, setRefreshing] = useState(false)

  const { activity, deadline, assignment, modName, status } = info
  const cvUrl =
    activity.data?.cvUrl ??
    (cmid !== null ? `${campusVirtualUrl}/mod/${modName ?? 'assign'}/view.php?id=${cmid}` : '')
  const name = info.name ?? ''
  const courseName = info.course?.fullName ?? t('activity.noCourse')

  const refresh = async () => {
    setRefreshing(true)
    await info.refetch().catch(() => undefined)
    setRefreshing(false)
  }

  const share = () => {
    if (cmid === null) return
    const link = `campuspulse://activity/${cmid}`
    void Share.share({
      message: [
        t('activity.shareText', { name, course: look?.short ?? courseName, link }),
        t('activity.shareCv', { link: cvUrl }),
      ].join('\n'),
    }).catch(() => undefined)
  }

  // Gone, or never there: the API says 404/410, or passes on Moodle's "can't find that record".
  const failure = activity.error instanceof ApiError ? activity.error : null
  const moodleError = (failure?.body as { moodleError?: string } | null)?.moodleError ?? ''
  const missing =
    cmid === null ||
    failure?.status === 404 ||
    failure?.status === 410 ||
    moodleError.startsWith('invalidrecord')

  let content
  if (missing) {
    content = (
      <EmptyState icon="search" title={t('activity.notFound')}>
        {t('activity.notFoundAbout')}
      </EmptyState>
    )
  } else if (
    !activity.data &&
    !deadline &&
    (status.isPending || (info.connected && activity.isPending))
  ) {
    content = <Loading />
  } else {
    content = (
      <>
        {name ? (
          <View style={styles.heading}>
            <Text
              style={[type.headlineS, styles.ink]}
              accessibilityRole="header"
              maxFontSizeMultiplier={1.5}
            >
              {name}
            </Text>
            <DueLine
              activity={activity.data}
              deadline={deadline}
              assignment={assignment.data}
              now={now}
            />
          </View>
        ) : null}
        <ConnectionBanner
          state={campusVirtual.state.status}
          uptLinked={me.data?.uptLinked === true}
          onConnect={() => void campusVirtual.connect()}
          onRetry={campusVirtual.retry}
          onProfile={() => router.navigate('/profile')}
        />
        {modName && SAYS_ITSELF.has(modName) ? null : <SavedNotice query={activity} />}
        {activity.isError && !activity.data && info.connected && !missing ? (
          <Banner
            tone="error"
            title={t('activity.loadFailed')}
            action={
              <Button
                label={t('activity.retry')}
                variant="text"
                onPress={() => void activity.refetch()}
              />
            }
          >
            {t('activity.loadFailedAbout')}
          </Banner>
        ) : null}
        {activity.data && !activity.data.available ? (
          <Banner tone="info" icon="lock" title={t('activity.restricted')}>
            {activity.data.restriction ? moodleText(activity.data.restriction) : undefined}
          </Banner>
        ) : null}
        {assignment.data ? <GradeCard detail={assignment.data} cvUrl={cvUrl} /> : null}
        {activity.data ? <Description activity={activity.data} /> : null}
        {info.isAssignment ? (
          <AssignmentView info={info} cvUrl={cvUrl} now={now} />
        ) : modName === 'forum' && cmid !== null ? (
          <ForumView cmid={cmid} enabled={info.connected} now={now} />
        ) : modName === 'quiz' && cmid !== null ? (
          <QuizView cmid={cmid} enabled={info.connected} now={now} />
        ) : (modName === 'choice' || modName === 'choicegroup') && cmid !== null ? (
          <ChoiceView cmid={cmid} enabled={info.connected} />
        ) : modName === 'questionnaire' && cmid !== null ? (
          <QuestionnaireView cmid={cmid} enabled={info.connected} now={now} />
        ) : modName === 'feedback' && cmid !== null ? (
          <FeedbackView cmid={cmid} enabled={info.connected} now={now} />
        ) : modName === 'attendance' && cmid !== null ? (
          <AttendanceView cmid={cmid} enabled={info.connected} />
        ) : modName === 'data' && cmid !== null ? (
          <DatabaseView cmid={cmid} enabled={info.connected} now={now} />
        ) : activity.data || deadline ? (
          <CvOnlyCard modName={modName} cvUrl={cvUrl} />
        ) : null}
        <WhenList
          activity={activity.data}
          deadline={deadline}
          assignment={assignment.data}
          now={now}
        />
        {info.completionState && info.connected && info.completion.data ? (
          <CompletionRow
            state={info.completionState}
            courseId={activity.data?.courseId ?? info.course?.id ?? 0}
            name={name}
            course={courseName}
          />
        ) : null}
      </>
    )
  }

  return (
    <View style={styles.screen}>
      <Animated.View style={[styles.screen, body]}>
        <KeyboardScroll
          onScroll={bar.onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          bottomOffset={space.xl}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              progressViewOffset={insets.top + BAR}
              colors={[color.primary]}
              progressBackgroundColor={color.surfaceContainerHigh}
            />
          }
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + BAR + space.sm, paddingBottom: insets.bottom + space.xxl },
          ]}
        >
          {content}
        </KeyboardScroll>
      </Animated.View>
      <TopAppBar
        title={kind(modName)}
        scrollY={bar.scrollY}
        onBack={() => void flight.close()}
        backLabel={t('nav.back')}
        center={
          <View style={styles.barCenter}>
            {look ? (
              <SubjectAvatar short={look.short} tone={look.tone} shape={look.shape} size={32} />
            ) : null}
            <View style={styles.flex}>
              <Text
                style={[type.titleM, styles.ink]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                accessibilityRole="header"
              >
                {look?.short ?? kind(modName)}
              </Text>
              {look ? (
                <Text
                  style={[type.labelM, styles.muted]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                >
                  {kind(modName)}
                </Text>
              ) : null}
            </View>
          </View>
        }
        actions={
          cmid !== null && !missing && name ? (
            <>
              <IconButton icon="share" label={t('activity.share')} onPress={share} />
              <IconButton
                icon="openInNew"
                label={t('activity.openOnCv')}
                onPress={() => openLink(cvUrl)}
              />
            </>
          ) : undefined
        }
      />
      <ConnectProblemSheet
        problem={campusVirtual.problem}
        onClose={campusVirtual.clearProblem}
        onConnect={() => void campusVirtual.connect()}
      />
    </View>
  )
}

/**
 * The connection's state, when it stops the screen from reading or writing: not connected (with
 * UPT linked, connect here; without, Profile links UPT first), expired (connect again), or
 * CampusPulse not answering.
 */
function ConnectionBanner({
  state,
  uptLinked,
  onConnect,
  onRetry,
  onProfile,
}: {
  state: ReturnType<typeof useCampusVirtual>['state']['status']
  uptLinked: boolean
  onConnect: () => void
  onRetry: () => void
  onProfile: () => void
}) {
  const { t } = useTranslation()
  if (state === 'disconnected' || state === 'connecting') {
    return (
      <Banner
        tone="info"
        icon="linkOff"
        title={t('activity.notConnected')}
        action={
          uptLinked ? (
            <Button
              label={t('activity.connect')}
              variant="text"
              loading={state === 'connecting'}
              onPress={onConnect}
            />
          ) : (
            <Button label={t('activity.goToProfile')} variant="text" onPress={onProfile} />
          )
        }
      >
        {uptLinked ? t('activity.notConnectedAbout') : t('activity.needsUpt')}
      </Banner>
    )
  }
  if (state === 'expired') {
    return (
      <Banner
        tone="warning"
        title={t('activity.expired')}
        action={<Button label={t('activity.connectAgain')} variant="text" onPress={onConnect} />}
      >
        {t('activity.expiredAbout')}
      </Banner>
    )
  }
  if (state === 'error') {
    return (
      <Banner
        tone="error"
        title={t('activity.loadFailed')}
        action={<Button label={t('activity.retry')} variant="text" onPress={onRetry} />}
      >
        {t('campusVirtual.errorUnreachable')}
      </Banner>
    )
  }
  return null
}

function Loading() {
  const { t } = useTranslation()
  return (
    <Waiting label={t('activity.loading')} style={styles.loading}>
      <Skeleton style={styles.skTitle} />
      <Skeleton style={styles.skLine} />
      <Skeleton style={styles.skCard} />
      <Skeleton style={styles.skCard} />
    </Waiting>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: space.lg, gap: space.xl },
  heading: { gap: space.xs },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  flex: { flex: 1 },
  barCenter: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  loading: { gap: space.lg },
  skTitle: { height: 32, width: '80%', borderRadius: 8 },
  skLine: { height: 20, width: '45%', borderRadius: 8 },
  skCard: { height: 120, borderRadius: 20 },
})
