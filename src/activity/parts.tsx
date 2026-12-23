import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { problemType } from '@/api/client'
import {
  completionKey,
  deadlinesKey,
  setCompletion,
  type CvActivity,
  type CvAssignmentDetail,
  type CvCompletion,
  type Deadline,
} from '@/campusVirtual/api'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { List, ListItem, SectionTitle } from '@/components/List'
import { openLink } from '@/components/openLink'
import { useSnackbar } from '@/components/Snackbar'
import { SwitchRow } from '@/components/Switch'
import { Text } from '@/components/Text'
import { haptic } from '@/design/haptics'
import { DownloadAll } from '@/files/DownloadAll'
import { useRelativeDue } from '@/i18n/due'
import { color, radius, space, type } from '@/theme'

import { FileRow } from './FileRow'
import { htmlToText, moodleText } from './html'
import { ms, useAssignmentText } from './text'

/** The kinds `activity.kind.*` names; anything else is an "Activity". */
const KINDS = new Set([
  'assign',
  'quiz',
  'forum',
  'choice',
  'choicegroup',
  'feedback',
  'questionnaire',
  'attendance',
  'lesson',
  'workshop',
  'data',
  'glossary',
  'wiki',
  'scorm',
  'h5pactivity',
  'lti',
  'bigbluebuttonbn',
  'resource',
  'folder',
  'page',
  'url',
  'book',
  'label',
])

export function useKindLabel() {
  const { t } = useTranslation()
  return (modName: string | null): string => {
    const known = modName && KINDS.has(modName) ? modName : 'other'
    // The key is one of KINDS (each has a string), which the typed keys can't follow.
    return t(`activity.kind.${known}` as 'activity.kind.other')
  }
}

export type EventWord = 'due' | 'close' | 'open' | 'expectcompletionon' | 'other'

/** What a timeline date means, from Moodle's event type (the web's `eventWordOf`). */
function eventWordOf(eventType: string): EventWord {
  switch (eventType) {
    case 'due':
    case 'close':
    case 'open':
    case 'expectcompletionon':
      return eventType
    default:
      return 'other'
  }
}

/** Moodle's date kinds (`dataid`) the app has its own words for; others keep Moodle's label. */
export const DATE_WORDS: Record<string, EventWord> = {
  timeopen: 'open',
  allowsubmissionsfromdate: 'open',
  opendate: 'open',
  timeavailablefrom: 'open',
  timeclose: 'close',
  cutoffdate: 'close',
  closedate: 'close',
  timeavailableto: 'close',
  duedate: 'due',
  timedue: 'due',
  deadline: 'due',
  completionexpected: 'expectcompletionon',
  expectcompletionon: 'expectcompletionon',
}

/**
 * The date that matters for an activity off the timeline, from its own dates, and what it means
 * (the web's `mainDate`): an opening still ahead first (nothing can be done before it), else the
 * due date, else the closing, else the opening that passed. "Opens in 14 days", never "Due".
 */
export function mainDate(
  dates: readonly { at: string; kind?: string | null }[],
  now: number,
): { at: number; word: EventWord } | null {
  const of = (word: EventWord) => {
    const at = dates
      .filter((date) => (DATE_WORDS[date.kind ?? ''] ?? 'other') === word)
      .map((date) => Date.parse(date.at))
      .filter((time) => !Number.isNaN(time))
    return at.length > 0 ? { at: Math.max(...at), word } : null
  }
  const opens = of('open')
  return (
    (opens && opens.at > now ? opens : null) ??
    of('due') ??
    of('close') ??
    opens ??
    of('expectcompletionon') ??
    of('other')
  )
}

/**
 * "Due in 7 days" in primary; once passed, the date it was due, in error (the web's DueLine). An
 * assignment with an extension counts to the extension (the original date stays in When).
 */
export function DueLine({
  activity,
  deadline,
  assignment,
  now,
}: {
  activity: CvActivity | undefined
  deadline: Deadline | null
  assignment: CvAssignmentDetail | undefined
  now: number
}) {
  const { t } = useTranslation()
  const relative = useRelativeDue()
  const text = useAssignmentText()
  // Not on the timeline (further than it reaches, or done): the activity's own dates.
  const own = mainDate(activity?.dates ?? [], now)
  const due = ms(assignment?.assignment.dueAt) ?? deadline?.dueAt ?? own?.at ?? null
  if (due === null || Number.isNaN(due)) return null
  const extension = ms(assignment?.submission.extensionDueAt)
  const extended = extension !== null && extension > due
  const dueAt = extended ? extension : due
  const word: EventWord = assignment
    ? 'due'
    : deadline
      ? eventWordOf(deadline.eventType)
      : (own?.word ?? 'due')
  const past = dueAt < now
  const line = extended
    ? past
      ? t('activity.extendedPast', { date: text.when(dueAt, now) })
      : t('activity.extendedFuture', { when: relative(dueAt, now) })
    : past
      ? t(`activity.past.${word}`, { date: text.when(dueAt, now) })
      : t(`activity.future.${word}`, { when: relative(dueAt, now) })
  return (
    <Text
      style={[type.titleM, styles.tabular, { color: past ? color.error : color.primary }]}
      maxFontSizeMultiplier={1.5}
    >
      {line}
    </Text>
  )
}

/** "Opens: " → "Opens": Moodle's own date labels end with a colon. */
const cleanLabel = (label: string) => moodleText(label).replace(/[:：]\s*$/, '')

/**
 * D's "When" list: the dates that matter and what each means. An assignment's from its rules
 * (opens, due, cut-off, the student's extension); any other kind's from Campus Virtual's own
 * labels, with its timeline date first.
 */
export function WhenList({
  activity,
  deadline,
  assignment,
  now,
}: {
  activity: CvActivity | undefined
  deadline: Deadline | null
  assignment: CvAssignmentDetail | undefined
  now: number
}) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const rows: { key: string; at: number; meaning: string; icon: 'event' | 'schedule' }[] = []
  if (assignment) {
    const rules = assignment.assignment
    const opens = ms(rules.opensAt)
    const due = ms(rules.dueAt)
    const cutoff = ms(rules.cutoffAt)
    const extension = ms(assignment.submission.extensionDueAt)
    if (opens !== null)
      rows.push({ key: 'opens', at: opens, meaning: t('assignments.detail.opens'), icon: 'event' })
    if (due !== null)
      rows.push({ key: 'due', at: due, meaning: t('assignments.detail.due'), icon: 'schedule' })
    if (cutoff !== null)
      rows.push({ key: 'cutoff', at: cutoff, meaning: t('activity.cutoff'), icon: 'schedule' })
    if (extension !== null)
      rows.push({ key: 'ext', at: extension, meaning: t('activity.extension'), icon: 'schedule' })
  } else {
    if (deadline) {
      rows.push({
        key: 'timeline',
        at: deadline.dueAt,
        meaning: t(`activity.event.${eventWordOf(deadline.eventType)}`),
        icon: 'schedule',
      })
    }
    for (const [i, date] of (activity?.dates ?? []).entries()) {
      const at = Date.parse(date.at)
      if (Number.isNaN(at) || rows.some((row) => row.at === at)) continue
      const word = date.kind ? DATE_WORDS[date.kind] : undefined
      const meaning =
        date.kind === 'cutoffdate'
          ? t('activity.cutoff')
          : word
            ? t(`activity.event.${word}`)
            : cleanLabel(date.label)
      rows.push({ key: `d${i}`, at, meaning, icon: 'event' })
    }
  }
  if (rows.length === 0) return null
  return (
    <View style={styles.section}>
      <SectionTitle>{t('activity.when')}</SectionTitle>
      <List>
        {rows.map((row) => (
          <ListItem
            key={row.key}
            icon={row.icon}
            headline={text.when(row.at, now)}
            supporting={row.meaning}
            accessibilityLabel={`${row.meaning}: ${text.when(row.at, now)}`}
          />
        ))}
      </List>
    </View>
  )
}

/**
 * The activity's description (Campus Virtual's HTML as plain text until the app renders HTML):
 * long ones show the start, then More. Its files below, each opening in the app's viewer.
 */
export function Description({ activity }: { activity: CvActivity }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  // A page's own text comes after its description (until pages get their own view, step 4).
  const body = [activity.descriptionHtml, activity.pageHtml ?? '']
    .map(htmlToText)
    .filter(Boolean)
    .join('\n\n')
  const long = body.length > 420 || body.split('\n').length > 7
  // An empty file is a page's own wrapper (index.html), nothing to open.
  const files = activity.files.filter((file) => file.size !== 0)
  if (!body && files.length === 0) return null
  return (
    <View style={styles.section}>
      {body ? (
        <View style={styles.description}>
          <Text
            selectable
            style={[type.bodyL, styles.ink]}
            numberOfLines={long && !open ? 6 : undefined}
          >
            {body}
          </Text>
          {long ? (
            <Button
              label={open ? t('activity.less') : t('activity.more')}
              variant="text"
              size="sm"
              onPress={() => setOpen(!open)}
            />
          ) : null}
        </View>
      ) : null}
      {files.length > 0 ? (
        <>
          <SectionTitle>{t('activity.files')}</SectionTitle>
          <List>
            {files.map((file) => (
              <FileRow
                key={file.fileId}
                name={file.name}
                bytes={file.size}
                fileId={file.fileId}
                mimeType={file.mimeType}
                modifiedAt={file.modifiedAt}
                cvUrl={activity.cvUrl}
                courseId={activity.courseId}
              />
            ))}
          </List>
          {activity.modName === 'folder' ? (
            <DownloadAll name={activity.name} files={files} />
          ) : null}
        </>
      ) : null}
    </View>
  )
}

/**
 * For every activity CampusPulse can't show yet (`courses-ux/03` §3.11, "Opens on Campus
 * Virtual"): what it is, one plain reason, and the way to it.
 */
export function CvOnlyCard({ modName, cvUrl }: { modName: string | null; cvUrl: string }) {
  const { t } = useTranslation()
  const kind = useKindLabel()
  return (
    <View style={styles.card}>
      <Text style={[type.titleM, styles.ink]}>{kind(modName)}</Text>
      <Text style={[type.bodyM, styles.muted]}>
        {modName && KINDS.has(modName) ? t('cvOnly.reason') : t('cvOnly.reasonOther')}
      </Text>
      <View style={styles.start}>
        <Button
          label={t('activity.openOnCv')}
          variant="tonal"
          icon="openInNew"
          onPress={() => openLink(cvUrl)}
        />
      </View>
    </View>
  )
}

/**
 * Whether it's done on Campus Virtual. Where the student ticks it off by hand (and Moodle still
 * allows it), a switch that marks it, behind a confirmation that names it: a Campus Virtual write.
 * The API reads the state again before writing and answers with the state after.
 */
export function CompletionRow({
  state,
  courseId,
  name,
  course,
}: {
  state: CvCompletion
  courseId: number
  name: string
  course: string
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const snackbar = useSnackbar()
  const [asking, setAsking] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const write = async (done: boolean) => {
    setBusy(true)
    setProblem(null)
    try {
      const next = await setCompletion(courseId, state.cmid, done)
      queryClient.setQueryData<CvCompletion[]>(completionKey(courseId), (list) =>
        (list ?? []).map((item) => (item.cmid === next.cmid ? next : item)),
      )
      void queryClient.invalidateQueries({ queryKey: deadlinesKey })
      setAsking(null)
      if (next.done === done) {
        haptic('success')
        snackbar(done ? t('activity.completion.savedDone') : t('activity.completion.savedNotDone'))
      } else {
        setProblem(t('activity.completion.notRecorded'))
      }
    } catch (error) {
      setAsking(null)
      haptic('reject')
      const kind = problemType(error)
      setProblem(
        kind === 'campus-virtual-not-allowed'
          ? t('activity.completion.notAllowed')
          : kind === 'campus-virtual-write-refused'
            ? t('activity.completion.failed')
            : t('activity.completion.unreachable'),
      )
      void queryClient.invalidateQueries({ queryKey: completionKey(courseId) })
    } finally {
      setBusy(false)
    }
  }

  const manual = state.tracking === 'manual'
  return (
    <View style={styles.section}>
      <SectionTitle>{t('activity.completion.title')}</SectionTitle>
      {manual && state.canMarkManually ? (
        <SwitchRow
          checked={state.done}
          onChange={(done) => setAsking(done)}
          label={state.done ? t('activity.completion.isDone') : t('activity.completion.notDone')}
          supporting={t('activity.completion.manual')}
          icon="taskAlt"
          disabled={busy}
          first
          last
        />
      ) : (
        <List>
          <ListItem
            icon={state.done ? 'checkCircle' : 'hourglassTop'}
            headline={
              state.done ? t('activity.completion.isDone') : t('activity.completion.notDone')
            }
            supporting={
              manual ? t('activity.completion.notAllowed') : t('activity.completion.automatic')
            }
          />
        </List>
      )}
      {problem ? (
        <Text style={[type.bodyM, styles.error]} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      ) : null}
      <Dialog
        open={asking !== null}
        onClose={() => {
          if (!busy) setAsking(null)
        }}
        busy={busy}
        icon="taskAlt"
        title={
          asking
            ? t('activity.completion.confirmTitleDone')
            : t('activity.completion.confirmTitleNotDone')
        }
        actions={
          <>
            <Button
              label={t('activity.completion.cancel')}
              variant="text"
              disabled={busy}
              onPress={() => setAsking(null)}
            />
            <Button
              label={
                asking ? t('activity.completion.markDone') : t('activity.completion.markNotDone')
              }
              variant="text"
              loading={busy}
              onPress={() => void write(asking === true)}
            />
          </>
        }
      >
        <Text style={[type.bodyM, styles.muted]}>
          {asking
            ? t('activity.completion.confirmDone', { name, course })
            : t('activity.completion.confirmNotDone', { name, course })}
        </Text>
      </Dialog>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  description: { gap: space.xs, alignItems: 'flex-start' },
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  start: { flexDirection: 'row' },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
  tabular: { fontVariant: ['tabular-nums'] },
})
