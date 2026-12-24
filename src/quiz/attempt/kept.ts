/**
 * What the phone keeps of a quiz attempt, so nothing is lost when Android ends the app: the answers
 * Campus Virtual doesn't have yet, which attempts are running (the way back to them), and the
 * answers that didn't get into one before it ended.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useSyncExternalStore } from 'react'

import type { Answer, AttemptInfo } from './api'
import type { Draft } from './draft'

const PREFIX = 'campuspulse.quiz.'
const RUNNING_KEY = `${PREFIX}running`
const waitingKey = (attemptId: number) => `${PREFIX}waiting.${attemptId}`
const unsavedKey = (cmid: number) => `${PREFIX}unsaved.${cmid}`

async function readJson<T>(key: string): Promise<T | null> {
  const saved = await AsyncStorage.getItem(key).catch(() => null)
  return saved ? (JSON.parse(saved) as T) : null
}
const keepJson = (key: string, value: unknown) =>
  (value === null
    ? AsyncStorage.removeItem(key)
    : AsyncStorage.setItem(key, JSON.stringify(value))
  ).catch(() => undefined)

// --- answers that wait ---

/** An answer in words, for the student to read when it didn't get in. */
export interface SaidAnswer {
  slot: number
  number: string | null
  /** Null: only its files didn't get in. */
  text: string | null
  /** An essay's files that didn't get in, or may not have. */
  files?: string[]
}

/** What the phone holds of one question that Campus Virtual doesn't have. */
export interface KeptAnswer {
  /** The answer that waits to be saved, and when the student gave it (the server's clock). */
  draft?: Draft
  typedAt?: string
  /** The answer as it is sent and as it is read, for when the attempt's time ran out meanwhile. */
  answer?: Answer
  said?: SaidAnswer
  /** It went with the move to this page, and no answer came: it is in when the attempt is there. */
  wentTo?: number
  /** An essay's files that were on their way, and whether the API has them for the hand-in. */
  files?: string[]
  filesKept?: boolean
  /** The student's own, which a newer one from elsewhere replaced: theirs to use again. */
  aside?: Draft
}

export const readWaiting = async (attemptId: number) =>
  (await readJson<Record<number, KeptAnswer>>(waitingKey(attemptId))) ?? {}

export const keepWaiting = (attemptId: number, answers: Record<number, KeptAnswer>) =>
  keepJson(waitingKey(attemptId), Object.keys(answers).length > 0 ? answers : null)

// --- answers that didn't get in ---

/** The answers of a quiz's last attempt that may not have got in before it ended. */
export interface UnsavedAnswers {
  attemptId: number
  answers: SaidAnswer[]
}

const unsaved = new Map<number, UnsavedAnswers | null>()

/** They stay until the student removes them (null), or another attempt loses some. */
export async function keepUnsaved(cmid: number, answers: UnsavedAnswers | null) {
  unsaved.set(cmid, answers)
  changed()
  await keepJson(unsavedKey(cmid), answers)
}

/** Those of this attempt, also the ones from before the app was closed. */
export async function readUnsaved(cmid: number, attemptId: number): Promise<SaidAnswer[]> {
  const kept = unsaved.get(cmid) ?? (await readJson<UnsavedAnswers>(unsavedKey(cmid)))
  return kept?.attemptId === attemptId ? kept.answers : []
}

/** Both lists, by question; the later one says how it is. */
export const mergeSaid = (before: SaidAnswer[], now: SaidAnswer[]) =>
  [...before.filter((one) => !now.some((other) => other.slot === one.slot)), ...now].sort(
    (a, b) => a.slot - b.slot,
  )

/** Kept on the phone until the student removes them. */
export function useUnsaved(cmid: number): UnsavedAnswers | null {
  useEffect(() => {
    if (unsaved.has(cmid)) return
    void readJson<UnsavedAnswers>(unsavedKey(cmid)).then((answers) => {
      if (unsaved.has(cmid)) return
      unsaved.set(cmid, answers)
      changed()
    })
  }, [cmid])
  return useSyncExternalStore(subscribe, () => unsaved.get(cmid) ?? null)
}

// --- the attempts that are running ---

export interface RunningQuiz {
  cmid: number
  attemptId: number
  name: string
  /** Where the student was in it: Campus Virtual doesn't know (it says the first page). */
  page: number
  /** When it ends, on this phone's clock: its time limit, or the quiz's closing (null: neither). */
  endsAt: number | null
  /** It has a time limit; else the quiz's closing can be days away. */
  timed: boolean
  /** How many answers wait to be saved. */
  waiting: number
  /** What the quiz does when its time is up; nothing here runs while the app is closed. */
  overdue: AttemptInfo['overdue']
  /** With a grace period: until when the student can still hand it in, on this phone's clock. */
  submitBy: number | null
}

/**
 * What its time counts to now: the end of the answers, then, where only the student can hand it in
 * after that (`toSubmit`), the end of the grace period.
 */
export function endOf({ endsAt, submitBy }: RunningQuiz, now: number) {
  const toSubmit = submitBy !== null && endsAt !== null && (endsAt <= now || endsAt === submitBy)
  return { at: toSubmit ? submitBy : endsAt, toSubmit }
}

const HOUR = 3_600_000
/** Whether its time is worth counting down: it is timed, or ends within the hour. */
export const countsDown = (quiz: { endsAt: number | null; timed: boolean }, now: number) =>
  quiz.endsAt !== null && (quiz.timed || quiz.endsAt - now < HOUR)

/** The one that ends first comes first. */
let running: RunningQuiz[] = []
/** What the app was closed on, read once at its start; nothing is written before that. */
let recalled: Promise<RunningQuiz[]> | null = null
let isRecalled = false
/** Ended before it was read. */
const endedEarly = new Set<number>()
let forgetting: Promise<void> = Promise.resolve()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
function changed() {
  for (const listener of listeners) listener()
}

function setAll(next: RunningQuiz[]) {
  const sorted = [...next].sort((a, b) => (a.endsAt ?? Infinity) - (b.endsAt ?? Infinity) || 0)
  if (JSON.stringify(sorted) === JSON.stringify(running)) return
  running = sorted
  changed()
  if (isRecalled) void keepJson(RUNNING_KEY, sorted.length > 0 ? sorted : null)
}

export function setRunning(quiz: RunningQuiz) {
  endedEarly.delete(quiz.cmid)
  setAll([...running.filter((other) => other.cmid !== quiz.cmid), quiz])
}

/** The attempt of this quiz ended, or was never running. */
export function notRunning(cmid: number) {
  if (!isRecalled) endedEarly.add(cmid)
  setAll(running.filter((quiz) => quiz.cmid !== cmid))
}

/** The attempts the app was closed on, and those opened since (they are the newer). */
export function recallRunning(): Promise<RunningQuiz[]> {
  recalled ??= forgetting
    .then(() => readJson<RunningQuiz[]>(RUNNING_KEY))
    .then((saved) => {
      const since = running
      const other = (saved ?? []).filter(
        ({ cmid }) => !endedEarly.has(cmid) && !since.some((quiz) => quiz.cmid === cmid),
      )
      isRecalled = true
      endedEarly.clear()
      running = saved ?? []
      setAll([...since, ...other])
      changed()
      return running
    })
  return recalled
}

export const runningQuizzes = () => running
export const useRunningQuizzes = () => useSyncExternalStore(subscribe, () => running)

/** Sign-out: nothing of an attempt stays for the next student. */
export function forgetAttempts(): Promise<void> {
  running = []
  recalled = null
  isRecalled = false
  endedEarly.clear()
  unsaved.clear()
  changed()
  forgetting = AsyncStorage.getAllKeys()
    .then((keys) => AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(PREFIX))))
    .catch(() => undefined)
  return forgetting
}
