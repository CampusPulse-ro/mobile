import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import type { components } from '@/api/schema'
import type { CvAssignmentDetail } from '@/campusVirtual/api'
import { Chip } from '@/components/Chip'
import { Icon } from '@/components/Icon'
import { List, SectionTitle } from '@/components/List'
import { Text } from '@/components/Text'
import { useGradeFormat } from '@/courses/model'
import { HtmlContent } from '@/html/HtmlContent'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'

import { FileRow } from '../FileRow'

type Schemas = components['schemas']
type Feedback = Schemas['CampusVirtualAssignmentFeedback']
type SubmittedFile = Schemas['CampusVirtualSubmittedFile']

/** What the rows need to know about where they are: the viewer's "Open on Campus Virtual". */
interface Place {
  courseId: number
  cvUrl: string
}

/**
 * The teacher's grade and feedback, first on a graded assignment (the web's `GradeCard`): the
 * grade, when it was given, the comments, the student's work with the teacher's notes drawn on it
 * (Moodle's annotated PDF) and the feedback files, each opening in the viewer. With nothing to show
 * yet, only where the grade is: being marked, or graded and not released. A reopened assignment's
 * grade is its previous attempt's, and says so.
 */
export function GradeCard({ detail, cvUrl }: { detail: CvAssignmentDetail; cvUrl: string }) {
  const { t } = useTranslation()
  const { assignment, submission, feedback, gradeState } = detail
  const updated = useGradeUpdated(assignment.cmid, feedback)
  if (!feedback) {
    // An older stored copy has no `gradeState`: as not graded.
    if (
      assignment.grading === 'none' ||
      (gradeState !== 'notReleased' && gradeState !== 'inMarking')
    )
      return null
    const marking = gradeState === 'inMarking'
    return (
      <View style={[styles.card, styles.pending]} accessible>
        <Icon
          name={marking ? 'rateReview' : 'hourglassTop'}
          size={24}
          color={color.onSurfaceVariant}
        />
        <View style={styles.flex}>
          <Text style={[type.titleM, styles.ink]}>{t('feedback.title')}</Text>
          <Text style={[type.bodyM, styles.muted]}>
            {t(marking ? 'feedback.inMarking' : 'feedback.notReleased')}
          </Text>
        </View>
      </View>
    )
  }
  return (
    <View style={styles.section}>
      <FeedbackBody
        feedback={feedback}
        grading={assignment.grading}
        handedIn={submission.files}
        title={t(
          submission.status === 'reopened'
            ? 'feedback.previousTitle'
            : assignment.grading === 'none'
              ? 'feedback.feedbackTitle'
              : 'feedback.title',
        )}
        updated={updated}
        place={{ courseId: assignment.courseId, cvUrl }}
      />
    </View>
  )
}

/**
 * A reopened assignment's earlier attempts, newest first, under the submission: what was handed in
 * each time and the feedback it got.
 */
export function PreviousAttempts({ detail, cvUrl }: { detail: CvAssignmentDetail; cvUrl: string }) {
  const { t } = useTranslation()
  const day = useShortDate()
  const { assignment } = detail
  const place = { courseId: assignment.courseId, cvUrl }
  // An older stored copy has no list.
  const attempts = detail.previousAttempts ?? []
  if (attempts.length === 0) return null
  return (
    <View style={styles.section}>
      <SectionTitle>{t('feedback.earlier')}</SectionTitle>
      {attempts.map((attempt) => (
        <View key={attempt.number} style={styles.attempt}>
          <View style={styles.row}>
            <Text style={[type.titleM, styles.ink]} accessibilityRole="header">
              {t('feedback.attempt', { number: attempt.number + 1 })}
            </Text>
            {attempt.modifiedAt ? (
              <Text style={[type.labelM, styles.muted]}>
                {t('feedback.handedIn', { date: day(attempt.modifiedAt) })}
              </Text>
            ) : null}
          </View>
          {attempt.text ? (
            <HtmlContent html={attempt.text} lines={4} courseId={assignment.courseId} />
          ) : null}
          {attempt.files.length > 0 ? (
            <Files files={attempt.files.map(asRow)} place={place} />
          ) : attempt.text ? null : (
            <Text style={[type.bodyM, styles.muted]}>{t('feedback.nothing')}</Text>
          )}
          {attempt.feedback ? (
            <FeedbackBody
              feedback={attempt.feedback}
              grading={assignment.grading}
              handedIn={attempt.files}
              title={t('feedback.title')}
              place={place}
              small
            />
          ) : null}
        </View>
      ))}
    </View>
  )
}

/** A grade and its feedback: the grade's card, then the teacher's words and files. */
function FeedbackBody({
  feedback,
  grading,
  handedIn,
  title,
  place,
  updated = false,
  small = false,
}: {
  feedback: Feedback
  grading: Schemas['CampusVirtualGrading']
  /** What was handed in: names the annotated PDF after it. */
  handedIn: SubmittedFile[]
  title: string
  place: Place
  updated?: boolean
  small?: boolean
}) {
  const { t } = useTranslation()
  const day = useShortDate()
  const grades = useGradeFormat()
  // The gradebook's value, as Grades shows it: points in the app's numbers, a scale's item or a
  // letter in Moodle's words. Without it, the grade as the assignment words it.
  const value = feedback.gradeValue
  const shown = value && (value.text || grading === 'points') ? grades.grade(value) : null
  const grade = grading === 'none' ? null : (shown ?? feedback.grade)
  // "report (with your teacher's notes).pdf": named after the one file handed in, so the student
  // knows it's their own work, marked up.
  const only = handedIn.length === 1 ? handedIn[0]!.name.replace(/\.[^.]+$/, '') : null
  const annotated = feedback.annotatedPdf
    ? {
        ...asRow(feedback.annotatedPdf),
        name: only ? t('feedback.annotated', { name: only }) : t('feedback.annotatedWork'),
      }
    : null
  const files = [...(annotated ? [annotated] : []), ...feedback.files.map(asRow)]
  const written = feedback.commentsHtml || feedback.other.length > 0
  return (
    <>
      <View style={[styles.card, small && styles.inner]}>
        <View style={styles.row}>
          <Text style={[small ? type.titleS : type.titleM, styles.ink]} accessibilityRole="header">
            {title}
          </Text>
          {feedback.gradedAt ? (
            <Text style={[type.labelM, styles.muted]}>
              {t('feedback.graded', { date: day(feedback.gradedAt) })}
            </Text>
          ) : null}
        </View>
        {grade ? (
          <View style={styles.grade}>
            <Text style={[small ? type.headlineS : type.displayS, styles.ink]}>{grade}</Text>
            {updated ? <Chip kind="small" label={t('feedback.updated')} /> : null}
          </View>
        ) : null}
        {written ? (
          <View style={styles.words}>
            {feedback.commentsHtml ? (
              <HtmlContent html={feedback.commentsHtml} lines={8} courseId={place.courseId} />
            ) : null}
            {feedback.other.map((part) => (
              <View key={part.type} style={styles.words}>
                <Text style={[type.titleS, styles.ink]}>{part.name}</Text>
                {part.html ? (
                  <HtmlContent html={part.html} textStyle={type.bodyM} courseId={place.courseId} />
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <Files
        files={[...files, ...feedback.other.flatMap((p) => p.files.map(asRow))]}
        place={place}
      />
    </>
  )
}

interface Row {
  name: string
  bytes: number | null
  fileId: string | null | undefined
  mimeType: string | null
  modifiedAt: string | null
}

/** A teacher's file or one the student handed in, as a row. */
const asRow = (file: Schemas['CampusVirtualFileRef'] | SubmittedFile): Row => ({
  name: file.name,
  bytes: 'bytes' in file ? file.bytes : file.size,
  fileId: file.fileId,
  mimeType: file.mimeType,
  modifiedAt: 'modifiedAt' in file ? file.modifiedAt : null,
})

function Files({ files, place }: { files: Row[]; place: Place }) {
  if (files.length === 0) return null
  return (
    <List>
      {files.map((file, i) => (
        <FileRow key={file.fileId ?? `${file.name}-${i}`} {...file} {...place} />
      ))}
    </List>
  )
}

/** "9 Dec", with the year when it isn't this one. */
function useShortDate() {
  const format = useDateTimeFormat()
  return (iso: string) => {
    const at = new Date(iso)
    const thisYear = at.getFullYear() === new Date().getFullYear()
    return format.custom(at, {
      day: 'numeric',
      month: 'short',
      ...(thisYear ? {} : { year: 'numeric' }),
    })
  }
}

const SEEN_KEY = 'campuspulse.seenGrades'
const seenGrades = async (): Promise<Record<number, string>> => {
  const saved = await AsyncStorage.getItem(SEEN_KEY).catch(() => null)
  return saved ? (JSON.parse(saved) as Record<number, string>) : {}
}

/** Sign-out: another student's grades are all new to them. */
export const forgetSeenGrades = () => void AsyncStorage.removeItem(SEEN_KEY).catch(() => undefined)

/**
 * Whether the grade changed since the student last saw it ("Updated"), remembered on this phone by
 * assignment. The first sight of a grade isn't an update.
 */
function useGradeUpdated(cmid: number, feedback: Feedback | null): boolean {
  const now = feedback ? `${feedback.grade ?? ''}|${feedback.gradedAt ?? ''}` : null
  /** What they had seen when the screen opened. */
  const [before, setBefore] = useState<string | null>(null)
  useEffect(() => {
    if (now === null) return
    void seenGrades().then((seen) => {
      const last = seen[cmid]
      if (last === now) return
      if (last) setBefore(last)
      return AsyncStorage.setItem(SEEN_KEY, JSON.stringify({ ...seen, [cmid]: now })).catch(
        () => undefined,
      )
    })
  }, [cmid, now])
  return before !== null && before !== now
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  inner: { padding: space.md, backgroundColor: color.surfaceContainerHigh },
  pending: { flexDirection: 'row', alignItems: 'flex-start' },
  attempt: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    borderWidth: 1,
    borderColor: color.outlineVariant,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: space.md,
    rowGap: space.xs,
  },
  grade: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md },
  words: { gap: space.sm },
  flex: { flex: 1, gap: space.xs },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
