import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'

import { mayHaveHappened } from '@/api/client'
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

import { countWords, fileProblems, setProblems } from '../checks'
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
  removeFile,
  setRemoved as storeRemoved,
  setText,
  stageKey,
  undoConversion,
  useStage,
} from './staging'

type Confirm =
  | {
      kind: 'save'
      title: string
      lines: string[]
      /** What goes out when it is confirmed, as the lines say. */
      change: Change
      /** The files Campus Virtual should list after it. */
      names: string[]
      /** When Campus Virtual's copy was last changed, as read for the confirmation. */
      before: string | null
    }
  | { kind: 'grade' | 'gradeFinal' }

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
  const setDraft = (text: string | null) => setText(key, text)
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

  // What the save would leave on Campus Virtual: the kept files (by id), then the new ones. A file
  // the API gave no id for can't be kept: a save that sends files replaces it.
  const filesChanged = added.length > 0 || removed.length > 0
  const kept = submission.files.filter((f) => f.fileId && !removed.includes(f.fileId))
  const after = filesChanged ? [...kept, ...added] : submission.files
  const textChanged = draft !== null && draft !== submission.text
  const changed = textChanged || filesChanged
  // Without drafts, saving IS submitting: the statement is accepted before it, as on the website.
  const needsStatement = !rules.drafts && rules.statement !== null
  const problems = setProblems({
    rules,
    submission,
    added,
    files: after,
    filesChanged,
    text: textChanged ? draft : null,
    statementAccepted: accepted,
    needsStatement,
  })
  const perFile = added.map((file) => fileProblems(file, after, rules))
  const blocked = problems.length > 0 || perFile.some((list) => list.length > 0)
  const course = text.course(rules)
  const values = { name: rules.name, course }

  /** After a write: Campus Virtual's re-read in the cache, and the lists it changes read again. */
  const settle = (next: CvAssignmentDetail) => {
    queryClient.setQueryData(assignmentKey(courseId, rules.id), next)
    void queryClient.invalidateQueries({ queryKey: deadlinesKey })
    void queryClient.invalidateQueries({ queryKey: assignmentsKey })
  }

  /** The assignment read again for a confirmation; null after saying why there is none. */
  const readAgain = async (): Promise<CvAssignmentDetail | null> => {
    setOutcome(null)
    setStep('checking')
    try {
      return await freshAssignment(courseId, rules.id)
    } catch (error) {
      setOutcome(text.failureBefore(error))
      return null
    } finally {
      setStep('idle')
    }
  }

  const prepareSave = async () => {
    if (busy || blocked) return
    const fresh = await readAgain()
    if (!fresh) return
    if (!fresh.actions.edit) {
      setOutcome({ ok: false, text: t('assignments.outcome.notAllowed') })
      return
    }
    const resubmits = !rules.drafts && fresh.submission.status === 'submitted'
    const names = (list: { name: string }[]) => list.map((f) => f.name).join(', ')
    // From what is there now: another device may have changed the files since this screen read them.
    const there = fresh.submission.files
    const stay = there.filter((f) => f.fileId && !removed.includes(f.fileId))
    const change: Change = {
      text: textChanged && draft !== null ? draft : undefined,
      acceptStatement: needsStatement ? accepted : undefined,
      keep: filesChanged ? stay.map((f) => f.fileId ?? '') : undefined,
      files: filesChanged ? added : undefined,
    }
    // Read back from the request itself: no file goes away without its name here.
    const gone = goesAway(fieldsOf(change), there)
    const left = filesChanged ? [...stay, ...added] : there
    const lines = [
      rules.drafts
        ? t('assignments.confirm.draft', values)
        : resubmits
          ? t('assignments.confirm.change', values)
          : t('assignments.confirm.submit', values),
      textChanged && draft !== null
        ? draft.trim() === ''
          ? t('assignments.confirm.textCleared')
          : t('assignments.confirm.text', { n: countWords(draft) })
        : null,
      added.length > 0 ? t('assignments.confirm.files', { names: names(added) }) : null,
      filesChanged && stay.length > 0
        ? t('assignments.confirm.keeps', { names: names(stay) })
        : null,
      gone.length > 0 ? t('assignments.confirm.removes', { names: names(gone) }) : null,
      filesChanged && left.length === 0 ? t('assignments.confirm.noFiles') : null,
    ].filter((line): line is string => line !== null)
    ask({
      kind: 'save',
      title: rules.drafts
        ? t('assignments.confirm.draftTitle')
        : resubmits
          ? t('assignments.confirm.changeTitle')
          : t('assignments.confirm.submitTitle'),
      lines,
      change,
      names: left.map((f) => f.name),
      before: fresh.submission.modifiedAt,
    })
  }

  /**
   * Hands in what was confirmed (`handIns.ts`): uploading, handing in, checking, then the receipt
   * from Campus Virtual's re-read. It goes on if the student leaves; the stage clears on a receipt.
   */
  const save = ({ change, names, before }: Extract<Confirm, { kind: 'save' }>) => {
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
        names,
        before,
      },
      change,
    )
  }

  // A hand-in of this stage that ran while this screen was closed (or before a restart).
  const job = useHandIn(key)
  useEffect(() => {
    void resumeHandIn(key)
  }, [key])
  useEffect(() => noticeArrival(key, detail), [key, detail])
  const sending = job !== null && isRunning(job.step)
  // After a receipt the form starts over.
  const [settled, setSettled] = useState<HandIn | null>(null)
  if (job?.step === 'done' && settled !== job) {
    setSettled(job)
    setAccepted(false)
    setPickerNote(null)
  }
  const jobFailure =
    job?.step === 'stopped'
      ? t('assign.send.stopped')
      : job?.step === 'failed' && job.failure
        ? job.failure.kind === 'dropped'
          ? t('assign.send.dropped')
          : job.failure.kind === 'unknown'
            ? t('assign.send.unknown')
            : job.failure.kind === 'filesGone'
              ? t('assign.send.filesGone')
              : job.failure.kind === 'notRecorded'
                ? t('assignments.outcome.notRecorded')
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
    ask({ kind: 'grade' })
  }

  const grade = async () => {
    closeConfirm()
    setStep('grading')
    try {
      const next = await submitForGrading(
        courseId,
        rules.id,
        rules.statement !== null && accepted,
      ).catch(async (error: unknown) => {
        // No word from the API: it may have gone through all the same, so Campus Virtual says.
        if (!mayHaveHappened(error)) throw error
        const seen = await assignmentAfterWrite(courseId, rules.id).catch(() => null)
        if (seen?.submission.status !== 'submitted') throw error
        return seen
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
      setOutcome(text.failure(error))
      haptic('reject')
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
  const offer = async (o: Offer) => {
    if (await runOffer(key, stage, o, zipName))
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
                      ? failureText(stage.failed.reason, file.name)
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
              tone="error"
              alert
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
          ) : receipt && !changed ? null : (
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
          {changed ? (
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
                onPress={() => setConfirm({ kind: 'gradeFinal' })}
              />
            ) : (
              <Button
                label={t('assignments.grading.button')}
                variant="text"
                onPress={() => void grade()}
              />
            )}
          </>
        }
      >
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
