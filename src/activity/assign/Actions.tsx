import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'

import { fateOf } from '@/api/client'
import {
  assignmentAfterWrite,
  assignmentKey,
  assignmentsKey,
  deadlinesKey,
  freshAssignment,
  submitForGrading,
  type CvAssignmentDetail,
} from '@/campusVirtual/api'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { Icon } from '@/components/Icon'
import { SectionTitle } from '@/components/List'
import { SwitchRow } from '@/components/Switch'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { haptic } from '@/design/haptics'
import { deviceAvailable } from '@/device'
import { safeName } from '@/files/store'
import { color, radius, space, type } from '@/theme'

import { cleanName, countWords, fileProblems, setProblems } from '../checks'
import { fileIcon } from '../FileRow'
import { useAssignmentText, type Outcome } from '../text'
import { rowOffer, scanFirst, setOffers, type Offer } from './offers'
import { pickFrom, recoverPicked, type Source } from './sources'
import {
  dismissHandIn,
  handIn,
  handInRunning,
  isRunning,
  noticeArrival,
  resumeHandIn,
  stopHandIn,
  useHandIn,
  type HandIn,
} from './handIns'
import { fieldsOf, goesAway, type Change } from './request'
import { HandInSteps, ReceiptCard } from './Sending'
import { AddSheet, OfferStrip, runOffer, StagedRow, useFailureText } from './Staged'
import {
  addFiles,
  keepText,
  putTextAside,
  removeFile,
  setRemoved as storeRemoved,
  setText,
  stageKey,
  takeTextBack,
  undoConversion,
  useStage,
} from './staging'

type Confirm =
  | {
      kind: 'save'
      title: string
      lines: string[]
      newer: string | null
      /** What goes out when it is confirmed, as the lines say. */
      change: Change
      /** The files Campus Virtual should list after it, as it names them. */
      files: { name: string; bytes: number | null }[]
    }
  | {
      kind: 'grade' | 'gradeFinal'
      /** That Campus Virtual had newer work than the screen showed, when it had. */
      newer: string | null
      modifiedAt: string | null
    }

/**
 * Changing the submission and submitting it for grading, only where Campus Virtual's own answer
 * allows it now (`actions`, which the API works out from Moodle's read and the dates); otherwise
 * the reason in one line. Edits stay here until saved: the online text, files kept or taken out
 * (by their ids) and new ones from the system picker, checked against the assignment's rules as
 * they change.
 *
 * Every write starts from a tap, reads the assignment again (when the copy is older than 30 s) and
 * asks first in a dialog that names the assignment, the course and what changes; submitting for
 * grading asks twice. The API checks it all again before writing, and answers with Campus
 * Virtual's re-read, which is what the screen shows afterwards.
 */
export function Actions({
  courseId,
  detail,
  now,
}: {
  courseId: number
  detail: CvAssignmentDetail
  now: number
}) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const queryClient = useQueryClient()
  const { assignment: rules, submission, actions } = detail

  // What the student is putting together lives in the stage: on the phone, across restarts.
  const key = stageKey(courseId, rules.id)
  const stage = useStage(key)
  const draft = stage.text
  const setDraft = (text: string) => setText(key, text, submission.text)
  const added = stage.files
  const removed = stage.removed
  const setRemoved = (change: (ids: string[]) => string[]) => storeRemoved(key, change(removed))
  const [adding, setAdding] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  // The dialog's content stays while it fades out; `confirmOpen` says whether it shows.
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const ask = (next: Confirm) => {
    setConfirm(next)
    setConfirmOpen(true)
  }
  const closeConfirm = () => setConfirmOpen(false)
  const [step, setStep] = useState<'idle' | 'checking' | 'saving' | 'grading'>('idle')
  const [pickerNote, setPickerNote] = useState<string | null>(null)
  const busy = step !== 'idle' || handInRunning(key)

  const filesChanged = added.length > 0 || removed.length > 0
  // Without drafts, saving IS submitting: the statement is accepted before it, as on the website.
  const needsStatement = !rules.drafts && rules.statement !== null
  /** What a save would leave on Campus Virtual, with this there now, and what stops it. */
  const plan = (there: CvAssignmentDetail) => {
    // The kept files (by id), then the new ones. A file the API gave no id for can't be kept: a
    // save that sends files replaces it.
    const kept = there.submission.files.filter((f) => f.fileId && !removed.includes(f.fileId))
    const after = filesChanged ? [...kept, ...added] : there.submission.files
    const textChanged = draft !== null && draft !== there.submission.text
    const problems = setProblems({
      rules: there.assignment,
      submission: there.submission,
      added,
      files: after,
      filesChanged,
      text: textChanged ? draft : null,
      textBase: stage.textBase,
      statementAccepted: accepted,
      needsStatement,
    })
    const perFile = added.map((file) => fileProblems(file, after, there.assignment))
    const blocked = problems.length > 0 || perFile.some((list) => list.length > 0)
    return { kept, after, textChanged, problems, perFile, blocked }
  }
  const { kept, textChanged, problems, perFile, blocked } = plan(detail)
  const changed = textChanged || filesChanged
  // Another text on Campus Virtual than the one this was started from: which one, first.
  const elsewhere = problems.some((problem) => problem.kind === 'textElsewhere')
  const course = text.course(rules)
  const values = { name: rules.name, course }

  /** After a write: Campus Virtual's re-read in the cache, and the lists it changes read again. */
  const settle = (next: CvAssignmentDetail) => {
    queryClient.setQueryData(assignmentKey(courseId, rules.id), next)
    void queryClient.invalidateQueries({ queryKey: deadlinesKey })
    void queryClient.invalidateQueries({ queryKey: assignmentsKey })
  }

  /**
   * The assignment read again for a confirmation: the screen may have been open for hours, and they
   * may have handed in from a computer meanwhile. Null when there is nothing to ask: it couldn't be
   * read (said), or an earlier hand-in without an answer is there after all (its receipt shows).
   */
  const readAgain = async (): Promise<CvAssignmentDetail | null> => {
    setOutcome(null)
    setStep('checking')
    try {
      const fresh = await freshAssignment(courseId, rules.id)
      return noticeArrival(key, fresh) ? null : fresh
    } catch (error) {
      setOutcome(text.failureBefore(error))
      return null
    } finally {
      setStep('idle')
    }
  }

  /** It is there, says the API: read until it shows (`noticeArrival` makes that its receipt). */
  const loadAgain = async () => {
    setStep('checking')
    const fresh = await freshAssignment(courseId, rules.id).catch(() => null)
    if (fresh) noticeArrival(key, fresh)
    setStep('idle')
  }

  /** That there is newer work than the screen showed, for the confirmation. */
  const newerThanShown = (fresh: CvAssignmentDetail): string | null => {
    const { modifiedAt } = fresh.submission
    if (modifiedAt === submission.modifiedAt) return null
    return modifiedAt
      ? t('assign.confirm.newer', { date: text.when(Date.parse(modifiedAt), now) })
      : t('assign.confirm.newerGone')
  }

  const prepareSave = async () => {
    if (busy || blocked) return
    const fresh = await readAgain()
    if (!fresh) return
    if (!fresh.actions.edit) {
      setOutcome({ ok: false, text: t('assignments.outcome.notAllowed') })
      return
    }
    // With what is there now: it can stop this (another text), and the form says why.
    const next = plan(fresh)
    if (next.blocked) return
    const resubmits = !rules.drafts && fresh.submission.status === 'submitted'
    const names = (list: { name: string }[]) => list.map((f) => f.name).join(', ')
    const there = fresh.submission.files
    const change: Change = {
      text: next.textChanged && draft !== null ? draft : undefined,
      acceptStatement: needsStatement ? accepted : undefined,
      modifiedAt: fresh.submission.modifiedAt,
      keep: filesChanged ? next.kept.map((f) => f.fileId ?? '') : undefined,
      files: filesChanged ? added : undefined,
    }
    // Read back from the request itself: no file goes away without its name here.
    const gone = goesAway(fieldsOf(change), there)
    const lines = [
      rules.drafts
        ? t('assignments.confirm.draft', values)
        : resubmits
          ? t('assignments.confirm.change', values)
          : t('assignments.confirm.submit', values),
      change.text !== undefined
        ? change.text.trim() === ''
          ? t('assignments.confirm.textCleared')
          : t('assignments.confirm.text', { n: countWords(change.text) })
        : null,
      change.text !== undefined && fresh.submission.textHasFormatting
        ? t('assign.confirm.losesFormatting')
        : null,
      added.length > 0 ? t('assignments.confirm.files', { names: names(added) }) : null,
      filesChanged && next.kept.length > 0
        ? t('assignments.confirm.keeps', { names: names(next.kept) })
        : null,
      gone.length > 0 ? t('assignments.confirm.removes', { names: names(gone) }) : null,
      filesChanged && next.after.length === 0 ? t('assignments.confirm.noFiles') : null,
    ].filter((line): line is string => line !== null)
    ask({
      kind: 'save',
      title: rules.drafts
        ? t('assignments.confirm.draftTitle')
        : resubmits
          ? t('assignments.confirm.changeTitle')
          : t('assignments.confirm.submitTitle'),
      lines,
      newer: newerThanShown(fresh),
      change,
      files: [
        ...(filesChanged ? next.kept : there).map(({ name, bytes }) => ({ name, bytes })),
        ...added.map(({ name, size }) => ({ name: cleanName(name), bytes: size })),
      ],
    })
  }

  /**
   * Hands in what was confirmed (`handIns.ts`): uploading, handing in, checking, then the receipt
   * from Campus Virtual's re-read. It goes on if the student leaves; the stage clears on a receipt.
   */
  const save = ({ change, files }: Extract<Confirm, { kind: 'save' }>) => {
    closeConfirm()
    setOutcome(null)
    void handIn(
      key,
      {
        courseId,
        assignmentId: rules.id,
        cmid: rules.cmid,
        name: rules.name,
        drafts: rules.drafts,
        files,
        before: change.modifiedAt,
      },
      change,
    )
  }

  // A hand-in of this stage that ran while this screen was closed (or before a restart).
  const job = useHandIn(key)
  useEffect(() => {
    void resumeHandIn(key)
  }, [key])
  useEffect(() => void noticeArrival(key, detail), [key, detail])
  const sending = job !== null && isRunning(job.step)
  // After a receipt the form starts over.
  const [settled, setSettled] = useState<HandIn | null>(null)
  if (job?.step === 'done' && settled !== job) {
    setSettled(job)
    setAccepted(false)
    setPickerNote(null)
  }
  /** It is there, and only couldn't be read again: nothing to send, the page to load. */
  const unread = job?.step === 'failed' && job.failure?.kind === 'written'
  const jobFailure =
    job?.step === 'stopped'
      ? t('assign.send.stopped')
      : job?.step === 'failed' && job.failure
        ? job.failure.kind === 'dropped'
          ? t('assign.send.dropped')
          : job.failure.kind === 'unknown'
            ? t('assign.send.unknown')
            : job.failure.kind === 'written'
              ? t('assign.written')
              : job.failure.kind === 'filesGone'
                ? t('assign.send.filesGone')
                : job.failure.kind === 'notRecorded'
                  ? t('assignments.outcome.notRecorded')
                  : job.failure.kind === 'differs'
                    ? t('assign.send.differs')
                    : job.failure.kind === 'filesDiffer'
                      ? t('assignments.outcome.filesDiffer')
                      : text.failure(job.failure.error).text
        : null

  const prepareGrading = async () => {
    if (busy || changed || (rules.statement !== null && !accepted)) return
    const fresh = await readAgain()
    if (!fresh) return
    if (!fresh.actions.submitForGrading) {
      setOutcome({ ok: false, text: t('assignments.outcome.notAllowed') })
      return
    }
    ask({
      kind: 'grade',
      newer: newerThanShown(fresh),
      modifiedAt: fresh.submission.modifiedAt,
    })
  }

  const grade = async (modifiedAt: string | null) => {
    closeConfirm()
    setStep('grading')
    try {
      const next = await submitForGrading(courseId, rules.id, {
        acceptStatement: rules.statement !== null && accepted,
        modifiedAt,
      }).catch(async (error: unknown) => {
        // It went through, or it may have, now or in a moment: Campus Virtual says.
        const fate = fateOf(error)
        if (fate === 'not') throw error
        for (const pause of fate === 'made' ? [0] : [1500, 10_000]) {
          await new Promise((resolve) => setTimeout(resolve, pause))
          const seen = await assignmentAfterWrite(courseId, rules.id).catch(() => null)
          if (seen?.submission.status === 'submitted') return seen
        }
        throw error
      })
      settle(next)
      setAccepted(false)
      setOutcome(
        next.submission.status === 'submitted'
          ? { ok: true, text: t('assignments.outcome.submittedForGrading') }
          : { ok: false, text: t('assignments.outcome.notRecorded') },
      )
      haptic('success')
    } catch (error) {
      const failed = text.failure(error)
      setOutcome(failed)
      if (failed.ok) setAccepted(false)
      haptic(failed.ok ? 'success' : 'reject')
      void queryClient.invalidateQueries({ queryKey: assignmentKey(courseId, rules.id) })
    } finally {
      setStep('idle')
    }
  }

  /** From a source into the stage; a newly added file that fails a check buzzes. */
  const choose = async (source: Source) => {
    setAdding(false)
    setPickerNote(null)
    const result = await pickFrom(
      source,
      { scan: t('assign.source.scanName'), photo: t('assign.source.photoName') },
      key,
    )
    if (result.kind === 'unavailable') setPickerNote(t('assignments.edit.pickerUnavailable'))
    else if (result.kind === 'denied') setPickerNote(t('assign.source.cameraDenied'))
    else if (result.kind === 'failed') setPickerNote(t('assignments.edit.pickerFailed'))
    else if (result.kind === 'picked') {
      const made = addFiles(key, result.files)
      const all = [
        ...kept,
        ...stage.files.filter((f) => !made.some((m) => m.name === f.name)),
        ...made,
      ]
      if (made.some((file) => fileProblems(file, all, rules).length > 0)) haptic('reject')
    }
  }

  // A photo taken or picked while Android ended the app comes back here.
  useEffect(() => {
    void recoverPicked(key, { photo: t('assign.source.photoName') })
  }, [key, t])

  const router = useRouter()
  const failureText = useFailureText()
  const zipName = safeName(t('assign.zipName', { name: rules.name }))
  const offer = async (o: Offer, options?: { dropSymbols: boolean }) => {
    if (await runOffer(key, stage, o, zipName, options))
      AccessibilityInfo.announceForAccessibility(t('assign.convertedNotice'))
    else haptic('reject')
  }
  const preview = (file: { uri: string; name: string; mimeType: string }) =>
    router.push({
      pathname: '/file/[fileId]',
      params: { fileId: 'staged', src: file.uri, name: file.name, mime: file.mimeType, local: '1' },
    })
  const offers = rules.files ? setOffers(added, rules, kept.length) : []

  const outcomeBanner = outcome ? (
    <Banner
      tone={outcome.ok ? 'success' : 'error'}
      alert
      onDismiss={() => setOutcome(null)}
      dismissLabel={t('common.close')}
    >
      {outcome.text}
    </Banner>
  ) : null

  if (!actions.edit && !actions.submitForGrading) {
    return (
      <View style={styles.section}>
        {outcomeBanner}
        {actions.reason ? (
          <View style={styles.reason}>
            <Icon name="info" size={20} color={color.onSurfaceVariant} />
            <Text style={[type.bodyL, styles.muted, styles.flex]}>
              {text.reason(actions.reason, rules, submission, now)}
            </Text>
          </View>
        ) : null}
      </View>
    )
  }

  const words = countWords(draft ?? submission.text)
  const limit = rules.onlineText?.wordLimit ?? null
  const tooManyWords = problems.find((p) => p.kind === 'tooManyWords')
  const setLines = problems
    .filter((p) => p.kind !== 'nothing' && p.kind !== 'tooManyWords' && p.kind !== 'statement')
    .map(text.setProblem)

  const receipt =
    job?.step === 'done' ? <ReceiptCard job={job} onDone={() => dismissHandIn(key)} /> : null

  return (
    <View style={styles.section}>
      {outcomeBanner}
      {actions.edit ? null : receipt}
      {actions.edit ? (
        <View style={styles.section}>
          <SectionTitle>{t('assignments.edit.heading')}</SectionTitle>
          {!rules.drafts && submission.status === 'submitted' ? (
            <Text style={[type.bodyM, styles.muted]}>{t('assignments.edit.resubmitAbout')}</Text>
          ) : null}

          {elsewhere && draft !== null ? (
            <TextElsewhere
              there={submission.text}
              since={
                submission.modifiedAt ? text.when(Date.parse(submission.modifiedAt), now) : null
              }
              onKeep={() => keepText(key, submission.text)}
              onTake={() => {
                putTextAside(key)
                AccessibilityInfo.announceForAccessibility(t('assign.elsewhere.taken'))
              }}
            />
          ) : null}
          {rules.onlineText ? (
            <TextField
              label={t('assignments.detail.onlineText')}
              multiline
              value={draft ?? submission.text}
              onChangeText={setDraft}
              editable={!busy}
              placeholder={t('assignments.edit.textPlaceholder')}
              hint={
                limit !== null
                  ? t('assignments.edit.wordsLimit', { n: words, limit })
                  : t('assignments.edit.words', { n: words })
              }
              error={tooManyWords ? text.setProblem(tooManyWords) : null}
            />
          ) : null}
          {stage.textAside !== null ? (
            <View style={styles.aside}>
              <Icon name="history" size={16} color={color.onSurfaceVariant} />
              <Text style={[type.bodyS, styles.muted, styles.flex]}>
                {t('assign.elsewhere.aside', { count: countWords(stage.textAside) })}
              </Text>
              <Button
                label={t('assign.elsewhere.back')}
                icon="undo"
                variant="text"
                size="sm"
                disabled={busy}
                onPress={() => {
                  takeTextBack(key, submission.text)
                  AccessibilityInfo.announceForAccessibility(t('assign.elsewhere.backSaid'))
                }}
              />
            </View>
          ) : null}

          {rules.files ? (
            <View style={styles.files}>
              <Text style={[type.labelL, styles.muted]}>{t('assignments.detail.files')}</Text>
              <Text style={[type.bodyS, styles.muted]}>{text.limits(rules.files)}</Text>
              {submission.files.map((file, index) => {
                // A file without an id goes with any save that sends files (it can't be kept).
                const out = file.fileId ? removed.includes(file.fileId) : filesChanged
                return (
                  <EditFileRow
                    key={file.fileId ?? `${file.name}-${index}`}
                    name={file.name}
                    supporting={
                      !file.fileId && filesChanged
                        ? t('assignments.edit.cantKeep', { name: file.name })
                        : out
                          ? t('assignments.edit.takenOut')
                          : text.size(file.bytes)
                    }
                    out={out}
                    disabled={busy}
                    action={
                      file.fileId
                        ? out
                          ? {
                              icon: 'undo',
                              label: t('assignments.edit.putBackFile', { name: file.name }),
                              onPress: () =>
                                setRemoved((ids) => ids.filter((id) => id !== file.fileId)),
                            }
                          : {
                              icon: 'close',
                              label: t('assignments.edit.removeFile', { name: file.name }),
                              onPress: () => setRemoved((ids) => [...ids, file.fileId ?? '']),
                            }
                        : null
                    }
                  />
                )
              })}
              {stage.restored && !job ? (
                <Text style={[type.bodyM, styles.muted]}>{t('assign.restored')}</Text>
              ) : null}
              {offers.map((o) => (
                <OfferStrip
                  key={o.kind}
                  lead={
                    o.kind === 'zip'
                      ? t('assign.offerZip', {
                          count: kept.length + added.length,
                          allowed: t('assign.allowed', { count: rules.files?.maxFiles ?? 0 }),
                        })
                      : o.kind === 'pdfsToPdf'
                        ? t('assign.offerPdfs', {
                            count: o.ids.length,
                            allowed: t('assign.allowed', { count: rules.files?.maxFiles ?? 0 }),
                          })
                        : t('assign.offerImages', { count: o.ids.length })
                  }
                  offer={o}
                  disabled={busy || stage.converting.length > 0}
                  onOffer={(next) => void offer(next)}
                />
              ))}
              {added.map((file, index) => (
                <StagedRow
                  key={file.id}
                  stageKey={key}
                  file={file}
                  index={index}
                  total={added.length}
                  problems={(perFile[index] ?? []).map(text.fileProblem)}
                  offer={rules.files ? rowOffer(file, rules, perFile[index] ?? []) : null}
                  converting={stage.converting.includes(file.id)}
                  failure={
                    stage.failed?.ids.includes(file.id)
                      ? failureText(stage.failed, file.name)
                      : null
                  }
                  onWithout={
                    stage.failed?.reason === 'symbols' && stage.failed.ids.includes(file.id)
                      ? () =>
                          void offer({ kind: 'textToPdf', ids: [file.id] }, { dropSymbols: true })
                      : null
                  }
                  disabled={busy || stage.converting.length > 0}
                  onOffer={(next) => void offer(next)}
                  onUndo={() => {
                    undoConversion(key, file.id)
                    AccessibilityInfo.announceForAccessibility(
                      t('assign.undone', { name: file.name }),
                    )
                  }}
                  onRemove={() => removeFile(key, file.id)}
                  onPreview={() => preview(file)}
                />
              ))}
              <View style={styles.start}>
                <Button
                  label={t('assignments.edit.addFiles')}
                  icon="add"
                  variant="tonal"
                  disabled={busy}
                  onPress={() => setAdding(true)}
                />
              </View>
              {pickerNote ? (
                <Text style={[type.bodyM, styles.error]} accessibilityLiveRegion="polite">
                  {pickerNote}
                </Text>
              ) : null}
            </View>
          ) : null}

          {needsStatement ? (
            <Statement
              statement={rules.statement || t('assignments.statementFallback')}
              value={accepted}
              onChange={setAccepted}
              disabled={busy}
            />
          ) : null}

          {changed && setLines.length > 0 ? (
            <View style={styles.problems} accessibilityLiveRegion="polite">
              {setLines.map((line) => (
                <Text key={line} style={[type.bodyM, styles.error]}>
                  {line}
                </Text>
              ))}
            </View>
          ) : null}
          {jobFailure ? (
            <Banner
              tone={unread ? 'warning' : 'error'}
              alert
              action={
                unread ? (
                  <Button
                    label={t('assign.loadAgain')}
                    variant="text"
                    loading={step === 'checking'}
                    onPress={() => void loadAgain()}
                  />
                ) : undefined
              }
              onDismiss={() => dismissHandIn(key)}
              dismissLabel={t('common.close')}
            >
              {jobFailure}
            </Banner>
          ) : null}
          {/* In the steps' place, where the student is looking: the form above starts over. */}
          {receipt}
          {sending && job ? (
            <HandInSteps job={job} onStop={() => stopHandIn(key)} />
          ) : (receipt && !changed) || unread ? null : (
            <Button
              label={
                jobFailure
                  ? t('assign.send.tryAgain')
                  : rules.drafts
                    ? t('assignments.edit.saveDraft')
                    : t('assignments.edit.saveAndSubmit')
              }
              size="lg"
              icon={jobFailure ? 'refresh' : rules.drafts ? 'draft' : 'check'}
              loading={step === 'checking'}
              disabled={busy || blocked}
              onPress={() => void prepareSave()}
            />
          )}
          {sending ? (
            job.step === 'stopping' ? null : (
              <Text style={[type.bodyS, styles.muted]}>
                {t(job.stoppable ? 'assign.send.leaveNote' : 'assign.send.leaveScreenNote')}
              </Text>
            )
          ) : !changed ? (
            receipt ? null : (
              <Text style={[type.bodyS, styles.muted]}>{t('assignments.edit.noChanges')}</Text>
            )
          ) : needsStatement && !accepted ? (
            <Text style={[type.bodyS, styles.muted]}>{t('assignments.edit.acceptStatement')}</Text>
          ) : null}
        </View>
      ) : actions.reason ? (
        <View style={styles.reason}>
          <Icon name="info" size={20} color={color.onSurfaceVariant} />
          <Text style={[type.bodyL, styles.muted, styles.flex]}>
            {text.reason(actions.reason, rules, submission, now)}
          </Text>
        </View>
      ) : null}

      {actions.submitForGrading ? (
        <View style={styles.section}>
          <SectionTitle>{t('assignments.grading.heading')}</SectionTitle>
          <Text style={[type.bodyM, styles.muted]}>{t('assignments.grading.about')}</Text>
          {rules.statement !== null ? (
            <Statement
              statement={rules.statement || t('assignments.statementFallback')}
              value={accepted}
              onChange={setAccepted}
              disabled={busy}
            />
          ) : null}
          {changed && !unread ? (
            <Text style={[type.bodyM, styles.warn]}>{t('assignments.grading.saveFirst')}</Text>
          ) : null}
          <Button
            label={t('assignments.grading.button')}
            size="lg"
            variant="tonal"
            icon="taskAlt"
            loading={step === 'grading'}
            disabled={busy || changed || (rules.statement !== null && !accepted)}
            onPress={() => void prepareGrading()}
          />
          {rules.statement !== null && !accepted && !changed ? (
            <Text style={[type.bodyS, styles.muted]}>{t('assignments.grading.acceptFirst')}</Text>
          ) : null}
        </View>
      ) : null}

      <AddSheet
        open={adding}
        scanFirst={scanFirst(rules)}
        canScan={deviceAvailable}
        onClose={() => setAdding(false)}
        onPick={(source) => void choose(source)}
      />
      <Dialog
        open={confirmOpen}
        onClose={closeConfirm}
        title={
          confirm?.kind === 'save'
            ? confirm.title
            : confirm?.kind === 'gradeFinal'
              ? t('assignments.grading.finalTitle')
              : t('assignments.grading.confirmTitle')
        }
        icon={confirm?.kind === 'save' ? 'assignment' : 'taskAlt'}
        actions={
          <>
            <Button label={t('assignments.cancel')} variant="text" onPress={closeConfirm} />
            {confirm?.kind === 'save' ? (
              <Button
                label={
                  rules.drafts
                    ? t('assignments.edit.saveDraft')
                    : t('assignments.edit.saveAndSubmit')
                }
                variant="text"
                onPress={() => save(confirm)}
              />
            ) : confirm?.kind === 'grade' ? (
              <Button
                label={t('assignments.grading.continue')}
                variant="text"
                onPress={() => setConfirm({ ...confirm, kind: 'gradeFinal' })}
              />
            ) : (
              <Button
                label={t('assignments.grading.button')}
                variant="text"
                onPress={() => void (confirm && grade(confirm.modifiedAt))}
              />
            )}
          </>
        }
      >
        {confirm?.newer ? <Text style={[type.bodyM, styles.warn]}>{confirm.newer}</Text> : null}
        {confirm?.kind === 'save' ? (
          confirm.lines.map((line) => (
            <Text key={line} style={[type.bodyM, styles.muted]}>
              {line}
            </Text>
          ))
        ) : (
          <Text style={[type.bodyM, styles.muted]}>
            {confirm?.kind === 'gradeFinal'
              ? t('assignments.grading.final')
              : t('assignments.grading.confirm', values)}
          </Text>
        )}
      </Dialog>
    </View>
  )
}

/** Campus Virtual has another text than the one this was started from: which of the two goes. */
function TextElsewhere({
  there,
  since,
  onKeep,
  onTake,
}: {
  there: string
  since: string | null
  onKeep: () => void
  onTake: () => void
}) {
  const { t } = useTranslation()
  return (
    <Banner
      tone="warning"
      alert
      title={t('assign.elsewhere.title')}
      action={
        <>
          <Button label={t('assign.elsewhere.keep')} variant="text" onPress={onKeep} />
          <Button label={t('assign.elsewhere.take')} variant="text" onPress={onTake} />
        </>
      }
    >
      <Text style={[type.bodyM, styles.elsewhere]}>
        {since ? t('assign.elsewhere.since', { date: since }) : t('assign.elsewhere.body')}
      </Text>
      {/* All of it is in the submission above. */}
      <Text style={[type.bodyM, styles.elsewhere, styles.quote]} numberOfLines={6}>
        {there.trim() || t('assign.elsewhere.empty')}
      </Text>
    </Banner>
  )
}

/** The assignment's statement and the switch that accepts it. */
function Statement({
  statement,
  value,
  onChange,
  disabled,
}: {
  statement: string
  value: boolean
  onChange: (accepted: boolean) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  return (
    <View style={styles.statement}>
      <Text style={[type.bodyM, styles.ink, styles.statementText]}>{statement}</Text>
      <SwitchRow
        checked={value}
        onChange={onChange}
        label={t('assignments.statement.label')}
        disabled={disabled}
        last
      />
    </View>
  )
}

/**
 * A file in the edit list: kept, taken out (struck through, with Put back), or new (with what's
 * wrong with it). Its one action is its own TalkBack element.
 */
function EditFileRow({
  name,
  supporting,
  problems = [],
  out = false,
  disabled,
  action,
}: {
  name: string
  supporting: string
  problems?: string[]
  out?: boolean
  disabled: boolean
  action: { icon: 'close' | 'undo'; label: string; onPress: () => void } | null
}) {
  return (
    <View style={[styles.fileRow, problems.length > 0 && styles.fileRowProblem]}>
      <Icon name={fileIcon(name)} color={out ? color.outline : color.onSurfaceVariant} />
      <View
        style={styles.flex}
        accessible
        accessibilityLabel={[name, supporting, ...problems].join(', ')}
      >
        <Text style={[type.bodyL, out ? styles.out : styles.ink]} numberOfLines={2}>
          {name}
        </Text>
        <Text style={[type.bodyM, styles.muted]}>{supporting}</Text>
        {problems.map((problem) => (
          <Text key={problem} style={[type.bodyM, styles.error]}>
            {problem}
          </Text>
        ))}
      </View>
      {action ? (
        <IconButton
          icon={action.icon}
          label={action.label}
          disabled={disabled}
          onPress={action.onPress}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  files: { gap: space.sm },
  start: { flexDirection: 'row' },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
  warn: { color: color.tertiary },
  elsewhere: { color: color.onLiveQuiet },
  quote: {
    marginTop: space.sm,
    paddingLeft: space.md,
    borderLeftWidth: 2,
    borderColor: color.onLiveQuiet,
  },
  aside: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  out: { color: color.outline, textDecorationLine: 'line-through' },
  reason: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  problems: { gap: space.xs },
  statement: { gap: 2 },
  statementText: {
    padding: space.lg,
    borderTopLeftRadius: radius.lgInc,
    borderTopRightRadius: radius.lgInc,
    borderBottomLeftRadius: radius.xs,
    borderBottomRightRadius: radius.xs,
    backgroundColor: color.surfaceContainer,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    minHeight: 56,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: color.surfaceContainer,
  },
  fileRowProblem: { borderColor: color.error },
})
