/**
 * Sending a hand-in (`mobile-d/04` §4.6, "Confirming, sending, the receipt"): the multipart
 * `PUT …/submission` in three visible steps (uploading with a real percentage, handing in, checking
 * with Campus Virtual), then the receipt from Campus Virtual's re-read, never from what was sent.
 *
 * The upload goes through the device module's background upload when the app has it (WorkManager,
 * a foreground service with a progress notification), so leaving the screen or the app doesn't
 * stop it; else through `fetch`. Its id is kept beside the stage, so a screen opened later (or
 * after a restart) picks it up, and when it was lost, a re-read decides what happened.
 */
import { CryptoDigestAlgorithm, digest } from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'
import { useSyncExternalStore } from 'react'

import { ApiError } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import { accessTokenAfterUnauthorized, getAccessToken } from '@/auth/session'
import {
  assignmentKey,
  assignmentsKey,
  deadlinesKey,
  freshAssignment,
  saveSubmission,
  type CvAssignmentDetail,
} from '@/campusVirtual/api'
import { apiBase } from '@/config'
import { haptic } from '@/design/haptics'
import { device, type Subscription, type UploadState } from '@/device'

import { clearStage, type StagedFile } from './staging'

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

export interface Receipt {
  at: number
  status: string
  files: { name: string; bytes: number; sha256: string | null }[]
  text: string
}

export interface HandIn {
  key: string
  courseId: number
  assignmentId: number
  cmid: number
  name: string
  drafts: boolean
  step: HandInStep
  sent: number
  total: number
  /** Names sent, in order, and their SHA-256s (for the receipt). */
  names: string[]
  hashes: Record<string, string>
  filesChanged: boolean
  /** When Campus Virtual's copy was last changed before this hand-in (the confirmation's re-read). */
  before: string | null
  /** Stop came after the files had gone, and Campus Virtual saved them anyway (said on the receipt). */
  tooLate: boolean
  /** New files sent (none: the step list starts at handing in). */
  uploads: number
  /** Through the device module's upload, which Stop can cancel. */
  stoppable: boolean
  failure: HandInFailure | null
  receipt: Receipt | null
}

/** What a save changes, as `saveSubmission` takes it. */
export interface Change {
  text?: string
  acceptStatement?: boolean
  keep?: string[]
  files?: StagedFile[]
}

const handIns = new Map<string, HandIn>()
const listeners = new Set<() => void>()
let snapshot: ReadonlyMap<string, HandIn> = new Map()
let events: Subscription | null = null

function publish() {
  snapshot = new Map(handIns)
  for (const listener of listeners) listener()
}

/** Under way: the form waits, the live bar shows it. */
export const isRunning = (step: HandInStep) =>
  step === 'uploading' || step === 'handingIn' || step === 'checking' || step === 'stopping'

function update(key: string, change: Partial<HandIn>) {
  const current = handIns.get(key)
  if (!current) return
  const next = { ...current, ...change }
  handIns.set(key, next)
  publish()
  const ended =
    (isRunning(current.step) && next.step === 'failed') ||
    (current.step !== 'done' && next.step === 'done')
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

export function useHandIn(key: string): HandIn | null {
  return useSyncExternalStore(subscribe, () => snapshot.get(key) ?? null)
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

// --- the upload's id beside the stage, for a screen opened later ---

const recordOf = (key: string) =>
  new File(new Directory(Paths.document, 'staging', key), 'handin.json')

type Saved = Pick<
  HandIn,
  | 'courseId'
  | 'assignmentId'
  | 'cmid'
  | 'name'
  | 'drafts'
  | 'names'
  | 'hashes'
  | 'filesChanged'
  | 'before'
> & { uploadId: string | null }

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

const hex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')

/** After a write: Campus Virtual's re-read in the cache, and the lists it changes read again. */
function settle(courseId: number, assignmentId: number, next: CvAssignmentDetail) {
  queryClient.setQueryData(assignmentKey(courseId, assignmentId), next)
  void queryClient.invalidateQueries({ queryKey: deadlinesKey })
  void queryClient.invalidateQueries({ queryKey: assignmentsKey })
}

/**
 * What Campus Virtual's re-read says about this hand-in: `receipt` when it holds what was sent (the
 * status a save gives, and the files by name), else why not. `sure` is for after the API answered
 * that it saved; otherwise (a Stop, a dropped connection) only a copy changed since the confirmation
 * counts, and anything else is `unchanged`.
 */
function judge(job: HandIn, next: CvAssignmentDetail, sure: boolean): Verdict {
  const expected = job.drafts ? 'draft' : 'submitted'
  const listed = next.submission.files.map((f) => f.name)
  const filesMatch =
    !job.filesChanged ||
    (listed.length === job.names.length && job.names.every((name) => listed.includes(name)))
  const moved = job.before === null || next.submission.modifiedAt !== job.before
  if (!sure)
    return moved && next.submission.status === expected && filesMatch ? 'receipt' : 'unchanged'
  if (next.submission.status !== expected) return { kind: 'notRecorded' }
  if (!filesMatch) return { kind: 'filesDiffer' }
  return 'receipt'
}

type Verdict = 'receipt' | 'unchanged' | { kind: 'notRecorded' } | { kind: 'filesDiffer' }

/** The receipt, from the re-read; the stage is cleared. */
function receive(key: string, job: HandIn, next: CvAssignmentDetail, tooLate = false) {
  update(key, {
    step: 'done',
    tooLate,
    receipt: {
      at: Date.now(),
      status: next.submission.status,
      text: next.submission.text,
      files: next.submission.files.map((f) => ({
        name: f.name,
        bytes: f.bytes,
        sha256: job.hashes[f.name] ?? null,
      })),
    },
  })
  keep(key, null)
  clearStage(key)
  haptic('success')
}

/** Campus Virtual read again (never the copy from before the write). */
async function reread(job: HandIn) {
  const next = await freshAssignment(job.courseId, job.assignmentId, 0)
  settle(job.courseId, job.assignmentId, next)
  return next
}

/** Step 3, after the API answered that it saved: the receipt, or why not. */
async function check(key: string) {
  const job = handIns.get(key)
  if (!job) return
  update(key, { step: 'checking' })
  try {
    const next = await reread(job)
    const verdict = judge(job, next, true)
    if (verdict === 'receipt') receive(key, job, next)
    else if (verdict !== 'unchanged') finish(key, verdict)
  } catch (error) {
    finish(key, { kind: 'refused', error })
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
/** Each hand-in of a stage gets a number: a late look gives up once another one started. */
const attempts = new Map<string, number>()

/**
 * After a Stop or a dropped connection, without the API's answer. The device module takes back
 * only what it hasn't sent yet, and the API finishes a save whose bytes all arrived, so Campus
 * Virtual's re-read decides: a receipt if the save happened anyway, else "stopped" or "dropped".
 * It looks again twice later, and a save that lands late still turns into the receipt.
 */
async function interrupted(key: string, how: 'stopped' | 'dropped') {
  const attempt = attempts.get(key)
  const job = handIns.get(key)
  if (!job) return
  update(key, { step: how === 'stopped' ? 'stopping' : 'checking' })
  const current = () => (attempts.get(key) === attempt ? handIns.get(key) : undefined)
  const look = async (): Promise<boolean> => {
    const now = current()
    if (!now) return true
    const next = await reread(now)
    if (judge(now, next, false) !== 'receipt') return false
    receive(key, now, next, how === 'stopped')
    return true
  }
  await wait(1500)
  try {
    if (await look()) return
    if (how === 'stopped') stopped(key)
    else finish(key, { kind: 'dropped' })
  } catch (error) {
    if (how === 'stopped') stopped(key)
    else finish(key, { kind: 'refused', error })
  }
  for (const later of [10_000, 30_000]) {
    await wait(later)
    const now = current()
    if (!now || (now.step !== 'stopped' && now.step !== 'failed')) return
    try {
      if (await look()) return
    } catch {
      // offline still: the screen's own reads show it when it comes back
    }
  }
}

function stopped(key: string) {
  keep(key, null)
  update(key, { step: 'stopped' })
}

function finish(key: string, failure: HandInFailure) {
  keep(key, null)
  update(key, { step: 'failed', failure })
  haptic('reject')
}

/** The device module's progress for one of ours, as steps. */
async function onTransfer(state: UploadState) {
  const key = [...handIns.values()].find((h) => uploadIds.get(h.key) === state.id)?.key
  if (!key) return
  const job = handIns.get(key)
  // The module repeats every upload's last state: only one under way moves on.
  if (!job || (job.step !== 'uploading' && job.step !== 'handingIn')) return
  if (state.state === 'running' || state.state === 'enqueued' || state.state === 'blocked') {
    const sent = state.sent
    const total = state.total || job.total
    update(key, { step: total > 0 && sent >= total ? 'handingIn' : 'uploading', sent, total })
  } else if (state.state === 'succeeded') {
    await settleUpload(key, state)
  } else if (state.state === 'cancelled') {
    await interrupted(key, 'stopped')
  } else if (state.state === 'failed') {
    await interrupted(key, 'dropped')
  }
}

const uploadIds = new Map<string, string>()
/** Stop pressed before the upload started. */
const stopAsked = new Set<string>()
/** One retry after our token was refused (an expired access token). */
const retried = new Set<string>()

async function settleUpload(key: string, state: UploadState) {
  const job = handIns.get(key)
  if (!job) return
  if (state.status === 401 && !retried.has(key)) {
    retried.add(key)
    const sent = (await getAccessToken()) ?? ''
    await accessTokenAfterUnauthorized(sent)
    update(key, { step: 'uploading', sent: 0 })
    await startUpload(key, pendingFiles.get(key) ?? [], pendingFields.get(key) ?? {})
    return
  }
  if (state.status >= 200 && state.status < 300) {
    await check(key)
    return
  }
  let body: unknown = null
  try {
    body = state.body ? JSON.parse(state.body) : null
  } catch {
    // a truncated or plain body: the status says enough
  }
  finish(key, { kind: 'refused', error: new ApiError(state.status, body) })
}

const pendingFiles = new Map<string, StagedFile[]>()
type Fields = { [name: string]: string }
const pendingFields = new Map<string, Fields>()

async function startUpload(key: string, files: StagedFile[], fields: Fields) {
  const job = handIns.get(key)
  if (!job || !device) return
  const token = await getAccessToken()
  const id = `handin-${key}-${Date.now()}`
  uploadIds.set(key, id)
  keep(key, {
    courseId: job.courseId,
    assignmentId: job.assignmentId,
    cmid: job.cmid,
    name: job.name,
    drafts: job.drafts,
    names: job.names,
    hashes: job.hashes,
    filesChanged: job.filesChanged,
    before: job.before,
    uploadId: id,
  })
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
}

/**
 * Hands in (or saves a draft): the confirmed change, in three steps. Files go through the device
 * module's background upload when the app has it; text alone, or an app without it, through
 * `fetch` (step 1 then has no percentage).
 */
export async function handIn(
  key: string,
  /** `names`: the files Campus Virtual should list after it (kept and new), to check against. */
  info: Pick<HandIn, 'courseId' | 'assignmentId' | 'cmid' | 'name' | 'drafts' | 'names' | 'before'>,
  change: Change,
) {
  const files = change.files ?? []
  const filesChanged = change.keep !== undefined || change.files !== undefined
  const viaDevice = device !== null && files.length > 0
  // Under way from the tap (the form waits), the SHA-256s while it shows.
  handIns.set(key, {
    key,
    ...info,
    step: files.length > 0 ? 'uploading' : 'handingIn',
    sent: 0,
    total: files.reduce((n, f) => n + (f.size ?? 0), 0),
    hashes: {},
    filesChanged,
    tooLate: false,
    uploads: files.length,
    stoppable: viaDevice,
    failure: null,
    receipt: null,
  })
  publish()
  uploadIds.delete(key)
  stopAsked.delete(key)
  const hashes: Record<string, string> = {}
  for (const file of files) {
    if (stopAsked.has(key)) return stopped(key)
    try {
      hashes[file.name] = hex(
        await digest(CryptoDigestAlgorithm.SHA256, await new File(file.uri).bytes()),
      )
    } catch {
      // the receipt just won't have this one's hash
    }
  }
  if (stopAsked.has(key)) return stopped(key)
  update(key, { hashes })
  retried.delete(key)
  attempts.set(key, (attempts.get(key) ?? 0) + 1)

  // The API reads the fields first, then the file parts in the order `files` declares them.
  const fields: Fields = {}
  if (change.text !== undefined) fields.text = change.text
  if (change.acceptStatement) fields.acceptStatement = 'true'
  if (filesChanged) {
    fields.keep = JSON.stringify(change.keep ?? [])
    fields.files = JSON.stringify(files.map((f) => ({ name: f.name, bytes: f.size ?? 0 })))
  }

  if (viaDevice) {
    pendingFiles.set(key, files)
    pendingFields.set(key, fields)
    try {
      await startUpload(key, files, fields)
    } catch (error) {
      finish(key, { kind: 'refused', error })
    }
    return
  }
  try {
    const next = await saveSubmission(info.courseId, info.assignmentId, {
      ...change,
      files: files.map((f) => ({ ...f, size: f.size ?? 0 })),
    })
    settle(info.courseId, info.assignmentId, next)
    await check(key)
  } catch (error) {
    // The API's refusal says why; without an answer (offline, a timeout) Campus Virtual decides.
    if (error instanceof ApiError) finish(key, { kind: 'refused', error })
    else await interrupted(key, 'dropped')
  }
}

/** Stop, while uploading: the files stay; Campus Virtual's re-read says whether it was in time. */
export function stopHandIn(key: string) {
  const id = uploadIds.get(key)
  if (id && device) device.cancelUpload(id)
  // Still working out the files' SHA-256s: nothing has gone yet.
  else stopAsked.add(key)
}

/** The step list and receipt go; the screen shows its form again. */
export function dismissHandIn(key: string) {
  keep(key, null)
  handIns.delete(key)
  publish()
}

/**
 * A screen opened while (or after) a hand-in of this stage ran without it in memory: the upload is
 * looked up by its id; when it's gone, Campus Virtual's re-read decides.
 */
export async function resumeHandIn(key: string) {
  if (handIns.has(key)) return
  const record = recorded(key)
  if (!record) return
  handIns.set(key, {
    key,
    courseId: record.courseId,
    assignmentId: record.assignmentId,
    cmid: record.cmid,
    name: record.name,
    drafts: record.drafts,
    step: 'checking',
    sent: 0,
    total: 0,
    names: record.names,
    hashes: record.hashes,
    filesChanged: record.filesChanged,
    before: record.before ?? null,
    tooLate: false,
    uploads: record.uploadId ? 1 : 0,
    stoppable: record.uploadId !== null,
    failure: null,
    receipt: null,
  })
  publish()
  attempts.set(key, (attempts.get(key) ?? 0) + 1)
  if (record.uploadId && device) {
    uploadIds.set(key, record.uploadId)
    events ??= device.addListener('onTransfer', (state) => void onTransfer(state))
    const state = await device.getUpload(record.uploadId).catch(() => null)
    if (state && (state.state === 'running' || state.state === 'enqueued')) {
      update(key, { step: 'uploading' })
      await onTransfer(state)
      return
    }
    if (state?.state === 'succeeded') {
      await settleUpload(key, state)
      return
    }
  }
  // The upload is gone (the app was closed, the phone restarted): Campus Virtual decides.
  await interrupted(key, 'dropped')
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
