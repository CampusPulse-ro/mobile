import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AnswerCard } from '@/activity/AnswerCard'
import { moodleText } from '@/activity/html'
import { Loaded } from '@/activity/Loaded'
import { ApiError, fateOf } from '@/api/client'
import { useCanSend } from '@/campusVirtual/access'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { Dialog } from '@/components/Dialog'
import { Icon } from '@/components/Icon'
import { SectionTitle } from '@/components/List'
import { openLink } from '@/components/openLink'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { useGradeFormat } from '@/courses/model'
import { haptic } from '@/design/haptics'
import { ChoicePills } from '@/forms/Choices'
import { currentLanguage } from '@/i18n'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'

import {
  markSession,
  openSessions,
  useAttendance,
  type Attendance,
  type Notice,
  type Session,
  type Sessions,
} from './api'

/**
 * Attendance on its activity screen (the web's `AttendanceView`). First what reading changes
 * nothing: the grade. Opening the sessions asks first, because Campus Virtual can mark the student
 * present on opening. Then the sessions around now, each with its status, or the statuses to mark
 * it with, or why it can't be marked from here: CampusPulse marks from its own server, so a session
 * for the campus network only is marked on Campus Virtual.
 */
export function AttendanceView({ cmid, enabled }: { cmid: number; enabled: boolean }) {
  const { t } = useTranslation()
  const query = useAttendance(cmid, { enabled })
  const [opened, setOpened] = useState<Sessions | null>(null)
  const [asking, setAsking] = useState(false)
  const [opening, setOpening] = useState(false)
  const [unsupported, setUnsupported] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const open = async () => {
    setOpening(true)
    setFailure(null)
    try {
      setOpened(await openSessions(cmid))
    } catch (error) {
      haptic('reject')
      if (error instanceof ApiError && error.type === 'campus-virtual-attendance-unsupported')
        setUnsupported(true)
      else setFailure(t('attendance.openFailed'))
    }
    setAsking(false)
    setOpening(false)
  }

  return (
    <Loaded query={query} enabled={enabled} label={t('attendance.loading')}>
      {(data) => (
        <>
          <Grade attendance={data} />
          {opened ? (
            <OpenedSessions
              cmid={cmid}
              cvUrl={data.cvUrl}
              opened={opened}
              onChange={setOpened}
              onLookAgain={() => setAsking(true)}
            />
          ) : (
            <AnswerCard
              cvUrl={data.cvUrl}
              lines={[t(unsupported ? 'attendance.unsupported' : 'attendance.openIntro')]}
              action={
                unsupported || !enabled
                  ? null
                  : {
                      label: t('attendance.open'),
                      icon: 'eventAvailable',
                      loading: opening,
                      onPress: () => setAsking(true),
                    }
              }
            >
              {failure ? <Banner tone="error">{failure}</Banner> : null}
            </AnswerCard>
          )}
          <Dialog
            open={asking}
            onClose={() => setAsking(false)}
            busy={opening}
            icon="eventAvailable"
            title={t('attendance.openConfirm.title')}
            actions={
              <>
                <Button
                  label={t('forms.cancel')}
                  variant="text"
                  disabled={opening}
                  onPress={() => setAsking(false)}
                />
                <Button
                  label={t('attendance.open')}
                  variant="text"
                  loading={opening}
                  onPress={() => void open()}
                />
              </>
            }
          >
            {t('attendance.openConfirm.body')}
          </Dialog>
        </>
      )}
    </Loaded>
  )
}

function Grade({ attendance }: { attendance: Attendance }) {
  const { t } = useTranslation()
  const format = useGradeFormat()
  const grade = attendance.grade ? format.grade(attendance.grade) : null
  const percent = attendance.grade ? format.percent(attendance.grade) : null
  return (
    <View style={styles.card} accessible>
      <Text style={[type.titleM, styles.ink]}>{t('attendance.grade')}</Text>
      {grade ? (
        <View style={styles.grade}>
          <Text style={[type.headlineS, styles.ink]}>{grade}</Text>
          {percent ? <Text style={[type.bodyM, styles.muted]}>{percent}</Text> : null}
        </View>
      ) : (
        <Text style={[type.bodyM, styles.muted]}>{t('attendance.noGrade')}</Text>
      )}
    </View>
  )
}

/** The summary, what Campus Virtual said, and the sessions around now. */
function OpenedSessions({
  cmid,
  cvUrl,
  opened,
  onChange,
  onLookAgain,
}: {
  cmid: number
  cvUrl: string
  opened: Sessions
  onChange: (next: Sessions) => void
  onLookAgain: () => void
}) {
  const { t } = useTranslation()
  return (
    <>
      {opened.recordedWhileOpening ? (
        <Banner tone="success">{t('attendance.recordedWhileOpening')}</Banner>
      ) : null}
      <Summary summary={opened.summary} />
      {opened.notices.map((notice) => (
        <NoticeLine key={notice} notice={notice} />
      ))}
      <View style={styles.section}>
        <SectionTitle>{t('attendance.sessions')}</SectionTitle>
        {opened.sessions.length === 0 ? (
          <Text style={[type.bodyM, styles.muted]}>{t('attendance.noSessions')}</Text>
        ) : (
          opened.sessions.map((session, i) => (
            <SessionCard
              key={session.id ?? `${session.time}-${i}`}
              cmid={cmid}
              cvUrl={cvUrl}
              session={session}
              onChange={onChange}
              onLookAgain={onLookAgain}
            />
          ))
        )}
        <Text style={[type.bodyS, styles.muted]}>{t('attendance.window')}</Text>
      </View>
    </>
  )
}

function Summary({ summary }: { summary: Sessions['summary'] }) {
  const { t } = useTranslation()
  const number = (value: number) =>
    value.toLocaleString(currentLanguage(), { maximumFractionDigits: 2 })
  const percent = (value: number) =>
    `${value.toLocaleString(currentLanguage(), { maximumFractionDigits: 1 })} %`
  const { takenSessions: taken, allSessions: all, takenPoints: points, takenMaxPoints } = summary
  const facts = [
    summary.takenPercentage !== null && {
      label: t('attendance.summary.soFar'),
      value: percent(summary.takenPercentage),
    },
    taken !== null && {
      label: t('attendance.summary.taken'),
      value: all !== null ? t('attendance.summary.ofAll', { taken, all }) : String(taken),
    },
    points !== null &&
      takenMaxPoints !== null && {
        label: t('attendance.summary.points'),
        value: `${number(points)} / ${number(takenMaxPoints)}`,
      },
    summary.maxPossiblePercentage !== null && {
      label: t('attendance.summary.atMost'),
      value: percent(summary.maxPossiblePercentage),
    },
  ].filter((fact) => fact !== false)
  if (facts.length === 0) return null
  return (
    <View style={[styles.card, styles.facts]}>
      {facts.map((fact) => (
        <View key={fact.label} style={styles.fact} accessible>
          <Text style={[type.labelM, styles.muted]}>{fact.label}</Text>
          <Text style={[type.titleM, styles.ink]}>{fact.value}</Text>
        </View>
      ))}
    </View>
  )
}

function NoticeLine({ notice }: { notice: Notice }) {
  const { t } = useTranslation()
  return (
    <View style={styles.line}>
      <Icon name="info" size={20} color={color.onSurfaceVariant} />
      <Text style={[type.bodyM, styles.muted, styles.flex]}>
        {t(`attendance.notice.${notice}`)}
      </Text>
    </View>
  )
}

/**
 * A session: when and for whom, then its status; or the statuses to mark it with (and its
 * password), behind a question that names both; or why it is marked on Campus Virtual.
 */
function SessionCard({
  cmid,
  cvUrl,
  session,
  onChange,
  onLookAgain,
}: {
  cmid: number
  cvUrl: string
  session: Session
  onChange: (next: Sessions) => void
  onLookAgain: () => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const snackbar = useSnackbar()
  const online = useCanSend()
  const [statusId, setStatusId] = useState<number | null>(null)
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  /** The session as it was when a mark got no answer: looked at again, it's another one. */
  const [unanswered, setUnanswered] = useState<{ session: Session; made: boolean } | null>(null)
  const unsure = unanswered?.session === session
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const { marking } = session
  const status = marking?.statuses.find((s) => s.id === statusId) ?? null
  // Campus time, or Campus Virtual's own words when it gave none.
  const when = session.startsAt
    ? `${format.date(new Date(session.startsAt))}, ${
        session.endsAt
          ? format.timeRange(new Date(session.startsAt), new Date(session.endsAt))
          : format.time(new Date(session.startsAt))
      }`
    : session.time

  const ask = () => {
    if (!status) return setProblem(t('attendance.chooseStatus'))
    if (marking?.passwordRequired && !password.trim())
      return setProblem(t('attendance.needPassword'))
    setProblem(null)
    setAsking(true)
  }
  const mark = async () => {
    if (session.id === null || !status) return
    setBusy(true)
    try {
      const next = await markSession(
        cmid,
        session.id,
        status.id,
        marking?.passwordRequired ? password : null,
      )
      haptic('success')
      snackbar(t('attendance.marked', { status: status.name }))
      onChange(next)
    } catch (error) {
      const fate = fateOf(error)
      haptic(fate === 'made' ? 'success' : 'reject')
      if (fate !== 'not') setUnanswered({ session, made: fate === 'made' })
      else {
        const known = error instanceof ApiError ? error : null
        const body = (known?.body ?? {}) as {
          reasons?: string[]
          inputProblems?: { name?: string }[]
        }
        setProblem(
          body.reasons?.length
            ? body.reasons.map(moodleText).join(' ')
            : known?.type === 'campus-virtual-invalid-input'
              ? t(
                  body.inputProblems?.some((p) => p.name === 'password')
                    ? 'attendance.needPassword'
                    : 'attendance.chooseStatus',
                )
              : known?.type === 'campus-virtual-not-allowed'
                ? t('attendance.notMarkable')
                : t('attendance.refused'),
        )
      }
    }
    setAsking(false)
    setBusy(false)
  }

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={[type.titleS, styles.ink]}>{when}</Text>
          {session.group ? <Text style={[type.bodyM, styles.muted]}>{session.group}</Text> : null}
        </View>
        {session.status ? <Chip kind="small" icon="check" label={session.status} /> : null}
      </View>
      {marking && !unsure ? (
        <>
          <ChoicePills
            label={t('attendance.status')}
            disabled={busy}
            items={marking.statuses.map((s) => ({ value: String(s.id), label: s.name }))}
            chosen={statusId === null ? [] : [String(statusId)]}
            onChoose={([value]) => {
              setStatusId(Number(value))
              setProblem(null)
            }}
          />
          {marking.someHiddenByTime ? (
            <Text style={[type.bodyS, styles.muted]}>{t('attendance.hiddenByTime')}</Text>
          ) : null}
          {marking.passwordRequired ? (
            <TextField
              label={t('attendance.password')}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
              value={password}
              onChangeText={(value) => {
                setPassword(value)
                setProblem(null)
              }}
            />
          ) : null}
          {marking.notices.map((notice) => (
            <NoticeLine key={notice} notice={notice} />
          ))}
          {problem ? (
            <View style={styles.line} accessibilityLiveRegion="polite">
              <Icon name="error" size={20} color={color.error} />
              <Text style={[type.bodyM, styles.error, styles.flex]}>{problem}</Text>
            </View>
          ) : null}
          <View style={styles.start}>
            <Button
              label={online ? t('attendance.mark') : t('forum.needsConnection')}
              icon="check"
              disabled={busy || !online}
              onPress={ask}
            />
          </View>
        </>
      ) : null}
      {unsure ? (
        <Banner
          tone="warning"
          action={<Button label={t('attendance.lookAgain')} variant="text" onPress={onLookAgain} />}
        >
          {t(unanswered.made ? 'attendance.recorded' : 'attendance.unsure')}
        </Banner>
      ) : null}
      {!marking && !session.status ? (
        <>
          <Text style={[type.bodyM, styles.muted]}>{t('attendance.notHere')}</Text>
          <View style={styles.start}>
            <Button
              label={t('activity.openOnCv')}
              icon="openInNew"
              variant="tonal"
              onPress={() => openLink(cvUrl)}
            />
          </View>
        </>
      ) : null}
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        busy={busy}
        icon="eventAvailable"
        title={t('attendance.markConfirm.title', { status: status?.name ?? '' })}
        actions={
          <>
            <Button
              label={t('forms.cancel')}
              variant="text"
              disabled={busy}
              onPress={() => setAsking(false)}
            />
            <Button
              label={t('attendance.mark')}
              variant="text"
              loading={busy}
              onPress={() => void mark()}
            />
          </>
        }
      >
        {t('attendance.markConfirm.body', { when })}
      </Dialog>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  grade: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: space.md },
  facts: { flexDirection: 'row', flexWrap: 'wrap' },
  fact: { flexGrow: 1, flexBasis: '40%', gap: 2 },
  section: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  line: { flexDirection: 'row', gap: space.md },
  start: { alignItems: 'flex-start' },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
})
