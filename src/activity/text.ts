import { useTranslation } from 'react-i18next'

import { ApiError, fateOf, problemType } from '@/api/client'
import type { CvAssignment, CvInputProblem, CvNotEditable, CvSubmission } from '@/campusVirtual/api'
import { isLanguage } from '@/i18n'
import { formatDateTime, useDateTimeFormat } from '@/i18n/format'

import type { FileProblem, SetProblem } from './checks'
import { moodleText } from './html'

/** What the student is told after a write (or a refused one). */
export type Outcome = { ok: boolean; text: string }

const KB = 1024

/** An ISO date from the API as milliseconds; null stays null. */
export const ms = (iso: string | null | undefined): number | null => (iso ? Date.parse(iso) : null)

/** An assignment's texts in the app's language: dates, statuses, limits, problems, outcomes. */
export function useAssignmentText() {
  const { t, i18n } = useTranslation()
  const format = useDateTimeFormat()
  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : 'en'
  const year = (value: number) => formatDateTime(value, { year: 'numeric' }, language)
  // The year only when it isn't this one's: an old course's assignments stay readable.
  const withYear = (day: string, value: number, now: number) =>
    year(value) === year(now) ? day : `${day} ${year(value)}`
  const number = (value: number) =>
    new Intl.NumberFormat(language === 'ro' ? 'ro-RO' : 'en-GB', {
      maximumFractionDigits: 1,
    }).format(value)

  const size = (bytes: number) => {
    if (bytes < KB) return t('assignments.size.b', { n: number(bytes) })
    if (bytes < KB * KB) return t('assignments.size.kb', { n: number(bytes / KB) })
    if (bytes < KB * KB * KB) return t('assignments.size.mb', { n: number(bytes / KB / KB) })
    return t('assignments.size.gb', { n: number(bytes / KB / KB / KB) })
  }

  /** "Wednesday 14 October, 23:59" (campus time), with the year when it isn't this year. */
  const when = (value: number, now: number) =>
    t('assignments.when.day', {
      day: withYear(format.date(value), value, now),
      time: format.time(value),
    })

  const fileProblem = (p: FileProblem): string => {
    switch (p.kind) {
      case 'wrongType':
        return t('assignments.problem.wrongType', { types: p.types.join(', ') })
      case 'tooBig':
        return t('assignments.problem.tooBig', { size: size(p.max) })
      case 'emptyFile':
        return t('assignments.problem.emptyFile')
      case 'unknownSize':
        return t('assignments.problem.unknownSize')
      case 'duplicate':
        return t('assignments.problem.duplicate')
    }
  }

  const setProblem = (p: SetProblem): string => {
    switch (p.kind) {
      case 'typesUnknown':
        return t('assignments.problem.typesUnknown')
      case 'tooMany':
        return t('assignments.problem.tooMany', { max: p.max })
      case 'nothing':
        return t('assignments.edit.noChanges')
      case 'empty':
        return t('assignments.problem.emptySubmission')
      case 'tooManyWords':
        return t('assignments.problem.tooManyWords', { words: p.words, limit: p.limit })
      case 'embedded':
        return t('assignments.edit.embeddedFiles')
      case 'textElsewhere':
        return t('assign.elsewhere.first')
      case 'statement':
        return t('assignments.edit.acceptStatement')
    }
  }

  /** The API's own check of what was sent (`campus-virtual-invalid-input`). */
  const inputProblem = (p: CvInputProblem): string => {
    const text = (() => {
      switch (p.kind) {
        case 'empty':
          return t('assignments.problem.emptySubmission')
        case 'statement':
          return t('assignments.problem.statement')
        case 'embeddedFiles':
          return t('assignments.edit.embeddedFiles')
        case 'typesUnknown':
          return t('assignments.problem.typesUnknown')
        case 'tooManyWords':
          return t('assignments.problem.tooManyWords', { words: p.words, limit: p.limit })
        case 'tooMany':
          return t('assignments.problem.tooMany', { max: p.max })
        case 'tooBig':
          return t('assignments.problem.tooBig', { size: size(p.maxBytes ?? 0) })
        case 'wrongType':
          return t('assignments.problem.wrongType', { types: (p.types ?? []).join(', ') })
        case 'sizeMismatch':
          return t('assignments.problem.sizeMismatch')
        case 'unknownFile':
          return t('assignments.problem.unknownFile')
        case 'duplicate':
          return t('assignments.problem.duplicate')
        case 'tooLong':
          return t('assignments.problem.tooLong')
        default:
          return t('assignments.problem.other')
      }
    })()
    return p.name ? `${p.name}: ${text}` : text
  }

  return {
    size,
    when,
    fileProblem,
    setProblem,
    course: (rules: CvAssignment) => rules.courseName || t('activity.noCourse'),
    status: (submission: CvSubmission) => {
      switch (submission.status) {
        case 'draft':
          return t('assignments.status.draft')
        case 'submitted':
          return t('assignments.status.submitted')
        case 'reopened':
          return t('assignments.status.reopened')
        default:
          return t('assignments.status.none')
      }
    },
    /** Why there's nothing to edit, in one line. */
    reason: (
      reason: NonNullable<CvNotEditable>,
      rules: CvAssignment,
      submission: CvSubmission,
      now: number,
    ) => {
      const opensAt = ms(rules.opensAt)
      const closesAt = ms(submission.extensionDueAt) ?? ms(rules.cutoffAt)
      switch (reason) {
        case 'notOpen':
          return opensAt !== null
            ? t('assignments.reason.notOpen', { when: when(opensAt, now) })
            : t('assignments.reason.notAllowed')
        case 'closed':
          return closesAt !== null
            ? t('assignments.reason.closed', { when: when(closesAt, now) })
            : t('assignments.reason.notAllowed')
        case 'submitted':
          return t('assignments.reason.submitted')
        case 'locked':
          return t('assignments.reason.locked')
        case 'nothingToSubmit':
          return t('assignments.reason.nothingToSubmit')
        case 'needsCampusVirtual':
          return t('assignments.reason.group')
        case 'notAllowed':
          return t('assignments.reason.notAllowed')
      }
    },
    /** "Up to 2 files · 1 MB each · .pdf" */
    limits: (files: NonNullable<CvAssignment['files']>) =>
      [
        files.maxFiles === 1
          ? t('assignments.limits.one')
          : t('assignments.limits.many', { n: files.maxFiles }),
        files.maxBytes > 0 ? t('assignments.limits.size', { size: size(files.maxBytes) }) : null,
        files.types.length > 0 ? files.types.join(', ') : t('assignments.limits.anyType'),
      ]
        .filter(Boolean)
        .join(' · '),
    /** The read before a confirmation failed: nothing was sent. */
    failureBefore: (error: unknown): Outcome => {
      switch (problemType(error)) {
        case 'campus-virtual-reconnect':
          return { ok: false, text: t('assignments.outcome.expiredBefore') }
        case 'campus-virtual-not-connected':
          return { ok: false, text: t('assignments.outcome.notConnectedBefore') }
      }
      return { ok: false, text: t('assignments.outcome.unreachableBefore') }
    },
    /** Why a write didn't happen, or may not have: what the student is shown. */
    failure: (error: unknown): Outcome => {
      const fate = fateOf(error)
      if (fate === 'made') return { ok: true, text: t('assign.written') }
      const body = (error instanceof ApiError ? (error.body ?? {}) : {}) as {
        reasons?: string[]
        inputProblems?: CvInputProblem[]
        detail?: string
        changed?: boolean
      }
      switch (problemType(error)) {
        case 'campus-virtual-not-allowed':
          return { ok: false, text: t('assignments.outcome.notAllowed') }
        case 'campus-virtual-invalid-input': {
          const problems = (body.inputProblems ?? []).map(inputProblem)
          return {
            ok: false,
            text: t('assignments.outcome.input', {
              problems: problems.join(' ') || t('assignments.problem.other'),
            }),
          }
        }
        case 'campus-virtual-write-refused': {
          const reasons = (body.reasons ?? []).map(moodleText).filter(Boolean)
          if (body.changed)
            return {
              ok: false,
              text: t('assign.refusedPartly', {
                message: reasons.join(' ') || t('assignments.outcome.failed'),
              }),
            }
          return {
            ok: false,
            text:
              reasons.length > 0
                ? t('assignments.outcome.failedReason', { reason: reasons.join(' ') })
                : t('assignments.outcome.failed'),
          }
        }
        case 'campus-virtual-submission-changed':
          return { ok: false, text: t('assign.changedMeanwhile') }
        case 'campus-virtual-error':
          return {
            ok: false,
            text: body.detail
              ? t('assignments.outcome.rejected', { reason: moodleText(body.detail) })
              : t('assignments.outcome.failed'),
          }
        case 'campus-virtual-reconnect':
          return { ok: false, text: t('assignments.outcome.expiredBefore') }
        case 'campus-virtual-not-connected':
          return { ok: false, text: t('assignments.outcome.notConnectedBefore') }
      }
      if (fate === 'unknown') return { ok: false, text: t('assignments.outcome.unreachable') }
      if (error instanceof ApiError && error.status >= 500)
        return { ok: false, text: t('assignments.outcome.unreachableBefore') }
      return { ok: false, text: t('assignments.outcome.failed') }
    },
  }
}
