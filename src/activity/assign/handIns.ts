/**
 * Sending a hand-in (`mobile-d/04` §4.6, "Confirming, sending, the receipt"): the multipart
 * `PUT …/submission` in three visible steps (uploading with a real percentage, handing in, checking
 * with Campus Virtual), then the receipt from Campus Virtual's re-read, never from what was sent.
 *
 * The upload goes through the device module's background upload when the app has it (WorkManager,
 * a foreground service with a progress notification), so leaving the screen or the app doesn't
 * stop it; else through `fetch`. What went out is recorded beside the stage (`handin.json`), so a
 * restart picks it up: the same upload by its id, the same request again when our token had expired
 * by the time it ran, and when it was lost, a re-read decides what happened. Sign-out cancels every
 * hand-in and forgets it (`abandonHandIns`).
 */
import { onlineManager } from '@tanstack/react-query'
import { CryptoDigestAlgorithm, digest } from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'
import { useSyncExternalStore } from 'react'

import { ApiError, fateOf, problemType, turnedDown } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import { accessTokenAfterUnauthorized, getAccessToken } from '@/auth/session'
import {
  assignmentAfterWrite,
  assignmentKey,
  assignmentsKey,
  deadlinesKey,
  saveSubmission,
  type CvAssignmentDetail,
} from '@/campusVirtual/api'
import { apiBase } from '@/config'
import { sameText } from '@/activity/html'
import { haptic } from '@/design/haptics'
import { device, type Subscription, type UploadState } from '@/device'

import { cleanName } from '../checks'
import { fieldsOf, type Change, type Fields } from './request'
import { stagedFiles, takenNow, takeOut, type StagedFile, type Taken } from './staging'

export type HandInStep =
  | 'uploading'
  | 'handingIn'
  | 'checking'
  /** After Stop: Campus Virtual's re-read says whether it came too late. */
  | 'stopping'
  | 'done'
  | 'failed'
  | 'stopped'

/** Why a hand-in didn't end in a receipt. */
export type HandInFailure =
  | { kind: 'refused'; error: unknown }
  | { kind: 'dropped' }
  | { kind: 'notRecorded' }
  | { kind: 'filesDiffer' }
  /** No answer, and Campus Virtual couldn't be read either: it may have it. */
  | { kind: 'unknown' }
  /** Campus Virtual has it, but couldn't be read to show it. */
  | { kind: 'written' }
  /** It never went, and a file it needs isn't on the phone any more. */
  | { kind: 'filesGone' }
  /** No answer, and Campus Virtual has something else since: not this. */
  | { kind: 'differs' }

export interface Receipt {
  at: number
  status: string
  files: { name: string; bytes: number; sha256: string | null }[]
  text: string
}

export interface HandIn {
  key: string
  /** Which hand-in this is: work that finishes for an earlier one, or after sign-out, is dropped. */
  attempt: number
  courseId: number
  assignmentId: number
  cmid: number
  name: string
  drafts: boolean
  step: HandInStep
  sent: number
  total: number
  /** The upload waits for a connection. */
  waiting: boolean
  /**
   * Every file Campus Virtual should list after it, as it names them (`bytes` null: not known), and
   * the SHA-256s of the new ones by that name (for the receipt).
   */
  files: { name: string; bytes: number | null }[]
  hashes: Record<string, string>
  /** When Campus Virtual's copy was last changed before this hand-in (the confirmation's re-read). */
  before: string | null
  /** Stop came after the files had gone, and Campus Virtual saved them anyway (said on the receipt). */
  tooLate: boolean
  /** New files sent (none: the step list starts at handing in). */
  uploads: number
  /** What went with it from the stage: a receipt takes out only that. */
  taken: Taken
  /** Something was added or changed after it went, and isn't in it (said on the receipt). */
  leftover: boolean
  /** Through the device module's upload, which Stop can cancel. */
  stoppable: boolean
  failure: HandInFailure | null
  receipt: Receipt | null
}

let attempts = 0
const handIns = new Map<string, HandIn>()
const listeners = new Set<() => void>()
let snapshot: ReadonlyMap<string, HandIn> = new Map()
let events: Subscription | null = null

function publish() {
  snapshot = new Map(handIns)
  for (const listener of listeners) listener()
}

/** The hand-in as it is now, or undefined once another one, a dismissal or sign-out replaced it. */
function current(job: HandIn): HandIn | undefined {
  const now = handIns.get(job.key)
  return now?.attempt === job.attempt ? now : undefined
}

/** Under way: the form waits, the live bar shows it. */
export const isRunning = (step: HandInStep) =>
  step === 'uploading' || step === 'handingIn' || step === 'checking' || step === 'stopping'

function update(job: HandIn, change: Partial<HandIn>) {
  const now = current(job)
  if (!now) return
  const next = { ...now, ...change }
  handIns.set(job.key, next)
  publish()
  const ended =
    (isRunning(now.step) && next.step === 'failed') || (now.step !== 'done' && next.step === 'done')
  if (ended) for (const listener of endListeners) listener(next)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const endListeners = new Set<(job: HandIn) => void>()
/** A hand-in ended in a receipt or a failure (the live bar's snackbar, when its screen is closed). */
export function onHandInEnd(listener: (job: HandIn) => void) {
  endListeners.add(listener)
  return () => {
    endListeners.delete(listener)
  }
}

/** The last hand-in of this stage, until it is dismissed. */
export const handInOf = (key: string): HandIn | null => snapshot.get(key) ?? null

export function useHandIn(key: string): HandIn | null {
  return useSyncExternalStore(subscribe, () => handInOf(key))
}

/** Whether a hand-in of this stage is under way (the form waits). */
export function handInRunning(key: string): boolean {
  const step = handIns.get(key)?.step
  return step !== undefined && isRunning(step)
}

/** Every hand-in this run knows of (the live bar). */
export function useHandIns(): ReadonlyMap<string, HandIn> {
  return useSyncExternalStore(subscribe, () => snapshot)
}

// --- what went out, beside the stage, for a restart ---

const stagesRoot = () => new Directory(Paths.document, 'staging')
const recordOf = (key: string) => new File(new Directory(stagesRoot(), key), 'handin.json')

type Saved = Pick<
  HandIn,
  'courseId' | 'assignmentId' | 'cmid' | 'name' | 'drafts' | 'files' | 'hashes' | 'before' | 'taken'
> & {
  /** The device module's upload, or null while there is none (a `fetch`, or not started yet). */
  uploadId: string | null
  /** The request as confirmed: its fields, and the stage's files by id. */
  fields: Fields
  fileIds: string[]
  /** What a record had before `files`. */
  names?: string[]
}

function keep(key: string, record: Saved | null) {
  try {
    const file = recordOf(key)
    if (record === null) {
      if (file.exists) file.delete()
      return
    }
    file.parentDirectory.create({ intermediates: true, idempotent: true })
    file.write(JSON.stringify(record))
  } catch {
    // a screen opened later re-reads Campus Virtual instead
  }
}

function recorded(key: string): Saved | null {
  try {
    const file = recordOf(key)
    return file.exists ? (JSON.parse(file.textSync()) as Saved) : null
  } catch {
    return null
  }
}

/** Every stage with a hand-in on record. */
function recordedKeys(): string[] {
  try {
    const root = stagesRoot()
    if (!root.exists) return []
    return root
      .list()
      .filter((entry) => entry instanceof Directory)
      .map((entry) => entry.name)
      .filter((key) => recordOf(key).exists)
  } catch {
    return []
  }
}

const hex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')

/** After a write: Campus Virtual's re-read in the cache, and the lists it changes read again. */
function settle(courseId: number, assignmentId: number, next: CvAssignmentDetail) {
  queryClient.setQueryData(assignmentKey(courseId, assignmentId), next)
  void queryClient.invalidateQueries({ queryKey: deadlinesKey })
  void queryClient.invalidateQueries({ queryKey: assignmentsKey })
}

/** Whether the submission has the files and the text that this hand-in leaves there. */
function holds(job: HandIn, { files, text }: CvAssignmentDetail['submission']): boolean {
  return (
    files.length === job.files.length &&
    job.files.every((file) =>
      files.some(
        (there) => there.name === file.name && (file.bytes === null || there.bytes === file.bytes),
      ),
    ) &&
    (job.taken.text === null || sameText(job.taken.text, text))
  )
}

const timeOf = (at: string | null) => (at ? Date.parse(at) : 0)

/**
 * What a read says about a hand-in whose answer never came: `there` (saved since the student
 * confirmed, with what went), `missing` (still the version from before) or `other` (changed since,
 * but not into this: they saved something else, from a browser). A file with the same name isn't
 * enough: that may be the old one.
 */
function becameOf(job: HandIn, { submission }: CvAssignmentDetail): 'there' | 'missing' | 'other' {
  if (timeOf(submission.modifiedAt) <= timeOf(job.before)) return 'missing'
  const status = submission.status === (job.drafts ? 'draft' : 'submitted')
  // A draft that they have submitted for grading elsewhere since.
  const further = job.drafts && submission.status === 'submitted'
  return (status || further) && holds(job, submission) ? 'there' : 'other'
}

/** The receipt, from the re-read; what went with it leaves the stage. */
function receive(job: HandIn, next: CvAssignmentDetail, tooLate = false) {
  keep(job.key, null)
  const leftover = takeOut(job.key, job.taken, next.submission.text)
  update(job, {
    step: 'done',
    failure: null,
    tooLate,
    leftover,
    receipt: {
      // Campus Virtual's own time: a late one is found minutes or days after it arrived.
      at: next.submission.modifiedAt ? Date.parse(next.submission.modifiedAt) : Date.now(),
      status: next.submission.status,
      text: next.submission.text,
      files: next.submission.files.map((f) => ({
        name: f.name,
        bytes: f.bytes,
        sha256: job.hashes[f.name] ?? null,
      })),
    },
  })
  haptic('success')
}

/** Campus Virtual read again (never the copy from before the write); null once it isn't ours. */
async function reread(job: HandIn): Promise<CvAssignmentDetail | null> {
  const next = await assignmentAfterWrite(job.courseId, job.assignmentId)
  if (!current(job)) return null
  settle(job.courseId, job.assignmentId, next)
  return next
}

/** Step 3, after the API answered that it saved: the receipt, or why not. */
async function check(job: HandIn) {
  update(job, { step: 'checking' })
  try {
    const next = await reread(job)
    const now = current(job)
    if (!next || !now) return
    if (next.submission.status !== (now.drafts ? 'draft' : 'submitted'))
      finish(now, { kind: 'notRecorded' })
    else if (!holds(now, next.submission)) finish(now, { kind: 'filesDiffer' })
    else receive(now, next)
  } catch {
    // Saved, says the API; Campus Virtual can't be read to show it.
    await interrupted(job, 'dropped', SAVED)
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const connected = () =>
  new Promise<void>((resolve) => {
    if (onlineManager.isOnline()) return resolve()
    const stop = onlineManager.subscribe((online) => {
      if (!online) return
      stop()
      resolve()
    })
  })

/** How a hand-in ends when Campus Virtual, read again, doesn't have it, has something else, or can't
 * be read. */
type Endings = Record<'missing' | 'other' | 'unread', HandInFailure>
/** No answer came: it may be there or not. */
const LOST: Endings = {
  missing: { kind: 'dropped' },
  other: { kind: 'differs' },
  unread: { kind: 'unknown' },
}
/** The API says it is saved. */
const SAVED: Endings = {
  missing: { kind: 'notRecorded' },
  other: { kind: 'filesDiffer' },
  unread: { kind: 'written' },
}

/**
 * After a Stop or a dropped connection, without the API's answer. The device module takes back
 * only what it hasn't sent yet, and the API finishes a save whose bytes all arrived, so Campus
 * Virtual's re-read decides: a receipt if the save happened anyway, else "stopped" or "dropped".
 * It looks again twice later, and a save that lands late still turns into the receipt. While Campus
 * Virtual can't be read, it says so instead, and looks again once there is a connection. `missing` is
 * what to say when Campus Virtual doesn't have it.
 */
async function interrupted(
  job: HandIn,
  how: 'stopped' | 'dropped',
  { missing, other, unread }: Endings = LOST,
) {
  update(job, { step: how === 'stopped' ? 'stopping' : 'checking' })
  const look = async (): Promise<'settled' | 'missing' | 'other' | 'unread'> => {
    try {
      const next = await reread(job)
      const now = current(job)
      if (!next || !now) return 'settled'
      const became = becameOf(now, next)
      if (became !== 'there') return became
      receive(now, next, how === 'stopped')
      return 'settled'
    } catch {
      return current(job) ? 'unread' : 'settled'
    }
  }
  const conclude = (seen: 'missing' | 'other' | 'unread') => {
    if (seen === 'unread') finish(job, unread)
    else if (how === 'stopped') stopped(job)
    else finish(job, seen === 'other' ? other : missing)
  }
  await wait(1500)
  let seen = await look()
  if (seen === 'settled') return
  conclude(seen)
  for (const pause of [() => wait(10_000), () => wait(30_000), connected]) {
    // Changed into something else: this one can't be saved over that any more.
    if (seen === 'other') return
    // The last look, once there is a connection again, is only for one never read.
    if (pause === connected && seen !== 'unread') return
    await pause()
    const now = current(job)
    if (!now || isRunning(now.step) || now.step === 'done') return
    const again = await look()
    if (again === 'settled') return
    if (again !== 'unread' && again !== seen) conclude(again)
    if (again !== 'unread') seen = again
  }
}

/**
 * Campus Virtual read again later (a pull to refresh, the screen opened again, before another
 * confirmation) while the form says that a hand-in isn't there or can't be told: when it is there
 * after all, that's its receipt, and true is the answer.
 */
export function noticeArrival(key: string, next: CvAssignmentDetail): boolean {
  const job = handIns.get(key)
  const lost =
    job?.step === 'failed' &&
    (job.failure?.kind === 'dropped' ||
      job.failure?.kind === 'unknown' ||
      job.failure?.kind === 'written')
  if (!job || (!lost && job.step !== 'stopped')) return false
  const became = becameOf(job, next)
  if (became === 'there') receive(job, next, job.step === 'stopped')
  else if (became === 'other' && lost)
    finish(job, job.failure?.kind === 'written' ? SAVED.other : LOST.other)
  return became === 'there'
}

function stopped(job: HandIn) {
  if (!current(job)) return
  keep(job.key, null)
  update(job, { step: 'stopped' })
}

function finish(job: HandIn, failure: HandInFailure) {
  if (!current(job)) return
  // Not seen yet: the record stays, so a restart looks again.
  if (failure.kind !== 'unknown' && failure.kind !== 'written') keep(job.key, null)
  update(job, { step: 'failed', failure })
  if (failure.kind !== 'written') haptic('reject')
}

/** The device module's progress for one of ours, as steps. */
async function onTransfer(state: UploadState) {
  const job = [...handIns.values()].find((h) => uploadIds.get(h.key) === state.id)
  // The module repeats every upload's last state: only one under way moves on.
  if (!job || (job.step !== 'uploading' && job.step !== 'handingIn')) return
  if (state.state === 'running' || state.state === 'enqueued' || state.state === 'blocked') {
    const sent = state.sent
    const total = state.total || job.total
    update(job, {
      step: total > 0 && sent >= total ? 'handingIn' : 'uploading',
      sent,
      total,
      waiting: state.state !== 'running' && !onlineManager.isOnline(),
    })
  } else if (state.state === 'succeeded') {
    await settleUpload(job, state)
  } else if (state.state === 'cancelled') {
    await interrupted(job, 'stopped')
  } else if (state.state === 'failed') {
    await interrupted(job, 'dropped')
  }
}

/** The device module's upload of each hand-in, once it has one. */
const uploadIds = new Map<string, string>()
/** Stop pressed with no upload to cancel yet: read before one starts. */
const stopAsked = new Set<string>()
/** The access token each upload went with (memory only). */
const sentWith = new Map<string, string>()
/** One retry after our token was refused (it expired while the upload waited). */
const retried = new Set<string>()

async function settleUpload(job: HandIn, state: UploadState) {
  if (state.status === 401 && !retried.has(job.key)) {
    retried.add(job.key)
    await sendAgain(job)
    return
  }
  if (state.status >= 200 && state.status < 300) {
    await check(job)
    return
  }
  let body: unknown = null
  try {
    body = state.body ? JSON.parse(state.body) : null
  } catch {
    // a truncated or plain body: the status says enough
  }
  await failed(job, new ApiError(state.status, body))
}

/** Refused because the submission changed since the confirmation, or changed all the same. */
const submissionMoved = (error: unknown) =>
  problemType(error) === 'campus-virtual-submission-changed' ||
  (error instanceof ApiError && (error.body as { changed?: boolean } | null)?.changed === true)

/**
 * The request ended in an error: a refusal says why. When it was saved without being read again, or
 * nobody knows whether it was (`fateOf`), Campus Virtual says what it has.
 */
async function failed(job: HandIn, error: unknown) {
  if (submissionMoved(error)) {
    // Read for the screen, and for this: an answer lost before, sent again, comes back as this.
    const next = await reread(job).catch(() => null)
    const now = current(job)
    if (now && next && becameOf(now, next) === 'there') receive(now, next)
    else finish(job, { kind: 'refused', error })
    return
  }
  const fate = fateOf(error)
  if (fate === 'not') finish(job, { kind: 'refused', error })
  else if (fate === 'made') await interrupted(job, 'dropped', SAVED)
  else
    await interrupted(
      job,
      'dropped',
      turnedDown(error) ? { ...LOST, missing: { kind: 'refused', error } } : LOST,
    )
}

/**
 * The same request once more, after a 401: the API refused it before reading it, so nothing was
 * saved. From the record and the stage, not from memory: the app may have been closed meanwhile.
 */
async function sendAgain(job: HandIn) {
  // The finished upload can't be cancelled: a Stop from here on is for the next one.
  uploadIds.delete(job.key)
  update(job, { step: 'uploading', sent: 0 })
  const record = recorded(job.key)
  const files = record && stagedFiles(job.key, record.fileIds)
  if (!record || !files) {
    finish(job, { kind: 'filesGone' })
    return
  }
  try {
    const refused = sentWith.get(job.key)
    if (refused) await accessTokenAfterUnauthorized(refused)
    await startUpload(job, files, record.fields)
  } catch (error) {
    finish(job, { kind: 'refused', error })
  }
}

const recordFor = (job: HandIn, uploadId: string | null, files: StagedFile[], fields: Fields) => ({
  courseId: job.courseId,
  assignmentId: job.assignmentId,
  cmid: job.cmid,
  name: job.name,
  drafts: job.drafts,
  files: job.files,
  hashes: current(job)?.hashes ?? job.hashes,
  before: job.before,
  taken: job.taken,
  uploadId,
  fields,
  fileIds: files.map((f) => f.id),
})

async function startUpload(job: HandIn, files: StagedFile[], fields: Fields) {
  if (!device) return
  const { key } = job
  // May refresh the token over the network: a Stop or a sign-out meanwhile counts.
  const token = await getAccessToken()
  if (!current(job)) return
  if (stopAsked.has(key)) {
    stopped(job)
    return
  }
  if (token) sentWith.set(key, token)
  const id = `handin-${key}-${Date.now()}`
  uploadIds.set(key, id)
  keep(key, recordFor(job, id, files, fields))
  events ??= device.addListener('onTransfer', (state) => void onTransfer(state))
  await device.startUpload({
    id,
    url: `${apiBase}/me/campus-virtual/courses/${job.courseId}/assignments/${job.assignmentId}/submission`,
    method: 'PUT',
    headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    fields,
    files: files.map((f) => ({ field: 'file', uri: f.uri, name: f.name, mimeType: f.mimeType })),
    title: job.name,
  })
  // A Stop (or sign-out) while the module was starting it may have found nothing to cancel.
  if (stopAsked.has(key) || !current(job)) device.cancelUpload(id)
}

/**
 * Whether a request fits the device module: Android's WorkManager takes at most 10 KB of input, and
 * a long online text goes past it (`fetch` then).
 */
function fitsUpload(files: StagedFile[], fields: Fields): boolean {
  const parts = files.map((f) => ({ uri: f.uri, name: f.name, mimeType: f.mimeType }))
  return new TextEncoder().encode(JSON.stringify({ fields, parts })).length < 7000
}

/**
 * Hands in (or saves a draft): the confirmed change, in three steps. Files go through the device
 * module's background upload when the app has it; text alone, or an app without it, through
 * `fetch` (step 1 then has no percentage).
 */
export async function handIn(
  key: string,
  /** `files`: what Campus Virtual should list after it (kept and new), to check against. */
  info: Pick<HandIn, 'courseId' | 'assignmentId' | 'cmid' | 'name' | 'drafts' | 'files' | 'before'>,
  change: Change,
) {
  if (handInRunning(key)) return
  const files = change.files ?? []
  const fields = fieldsOf(change)
  const viaDevice = device !== null && files.length > 0 && fitsUpload(files, fields)
  uploadIds.delete(key)
  stopAsked.delete(key)
  sentWith.delete(key)
  retried.delete(key)
  // Under way from the tap (the form waits), the SHA-256s while it shows.
  const job: HandIn = {
    key,
    attempt: ++attempts,
    ...info,
    step: files.length > 0 ? 'uploading' : 'handingIn',
    sent: 0,
    total: files.reduce((n, f) => n + (f.size ?? 0), 0),
    waiting: false,
    hashes: {},
    tooLate: false,
    uploads: files.length,
    taken: takenNow(key, files),
    leftover: false,
    stoppable: viaDevice,
    failure: null,
    receipt: null,
  }
  handIns.set(key, job)
  publish()
  const hashes: Record<string, string> = {}
  for (const file of files) {
    if (stopAsked.has(key)) break
    try {
      hashes[cleanName(file.name)] = hex(
        await digest(CryptoDigestAlgorithm.SHA256, await new File(file.uri).bytes()),
      )
    } catch {
      // the receipt just won't have this one's hash
    }
  }
  if (!current(job)) return
  if (stopAsked.has(key)) {
    stopped(job)
    return
  }
  update(job, { hashes })

  if (viaDevice) {
    try {
      await startUpload(job, files, fields)
    } catch (error) {
      finish(job, { kind: 'refused', error })
    }
    return
  }
  // On record too: closed meanwhile, the app looks at Campus Virtual when it is back.
  keep(key, recordFor(job, null, files, fields))
  try {
    const next = await saveSubmission(info.courseId, info.assignmentId, fields, files)
    if (!current(job)) return
    settle(info.courseId, info.assignmentId, next)
    await check(job)
  } catch (error) {
    await failed(job, error)
  }
}

/** Stop, while uploading: the files stay; Campus Virtual's re-read says whether it was in time. */
export function stopHandIn(key: string) {
  // Read before an upload starts and right after: it may not have reached the module yet.
  stopAsked.add(key)
  const id = uploadIds.get(key)
  if (id && device) device.cancelUpload(id)
}

/** The step list and receipt go; the screen shows its form again. */
export function dismissHandIn(key: string) {
  keep(key, null)
  handIns.delete(key)
  publish()
}

/**
 * A hand-in on record that isn't in memory (the app was closed while it went): the upload is
 * looked up by its id; when it's gone, or there was none, Campus Virtual's re-read decides.
 */
export async function resumeHandIn(key: string) {
  if (handIns.has(key)) return
  const record = recorded(key)
  if (!record) return
  const job: HandIn = {
    key,
    attempt: ++attempts,
    courseId: record.courseId,
    assignmentId: record.assignmentId,
    cmid: record.cmid,
    name: record.name,
    drafts: record.drafts,
    step: 'checking',
    sent: 0,
    total: 0,
    waiting: false,
    // A record from an app before `files` has their names.
    files: record.files ?? (record.names ?? []).map((name) => ({ name, bytes: null })),
    hashes: record.hashes,
    before: record.before ?? null,
    tooLate: false,
    uploads: record.fileIds?.length ?? 0,
    // A record from an app before `taken` has only the request.
    taken: record.taken ?? {
      files: record.fileIds ?? [],
      text: record.fields?.text ?? null,
      removed: [],
    },
    leftover: false,
    stoppable: record.uploadId !== null,
    failure: null,
    receipt: null,
  }
  handIns.set(key, job)
  publish()
  if (record.uploadId && device) {
    uploadIds.set(key, record.uploadId)
    events ??= device.addListener('onTransfer', (state) => void onTransfer(state))
    const state = await device.getUpload(record.uploadId).catch(() => null)
    if (!current(job)) return
    if (state && ['running', 'enqueued', 'blocked'].includes(state.state)) {
      update(job, { step: 'uploading' })
      await onTransfer(state)
      return
    }
    if (state?.state === 'succeeded') {
      await settleUpload(job, state)
      return
    }
  }
  // The upload is gone (the app was closed, the phone restarted): Campus Virtual decides.
  await interrupted(job, 'dropped')
}

/** At start, signed in: every hand-in on record, whichever screen opens first. */
export function resumeHandIns() {
  for (const key of recordedKeys()) void resumeHandIn(key)
}

/**
 * Sign-out: every hand-in is cancelled (also one from before a restart that nothing resumed) and
 * forgotten, before the stages go: the next student must not see it, and nothing may finish as the
 * one who left.
 */
export function abandonHandIns() {
  for (const key of recordedKeys()) {
    const id = recorded(key)?.uploadId
    if (id) device?.cancelUpload(id)
    keep(key, null)
  }
  for (const id of uploadIds.values()) device?.cancelUpload(id)
  for (const known of [uploadIds, stopAsked, sentWith, retried, handIns]) known.clear()
  publish()
}

/** The receipt as plain text, for Copy and Share (with each sent file's SHA-256). */
export function receiptText(
  job: HandIn,
  words: {
    title: string
    assignment: string
    when: string
    files: string
    text: string | null
  },
): string {
  const receipt = job.receipt
  if (!receipt) return ''
  return [
    words.title,
    words.assignment,
    words.when,
    words.files,
    ...receipt.files.map(
      (f) => `- ${f.name} (${f.bytes} B)${f.sha256 ? `\n  SHA-256 ${f.sha256}` : ''}`,
    ),
    words.text,
  ]
    .filter((line): line is string => Boolean(line))
    .join('\n')
}
