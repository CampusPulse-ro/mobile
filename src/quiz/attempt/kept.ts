/**
 * What the phone keeps of a quiz attempt, so nothing is lost when Android ends the app: the answers
 * Campus Virtual doesn't have yet, which attempts are running (the way back to them), and the
 * answers that didn't get into one before it ended.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useSyncExternalStore } from 'react'

import type { Answer } from './api'
import type { Base, Draft } from './draft'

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
  text: string
}

/** What the phone holds of one question that Campus Virtual doesn't have. */
export interface KeptAnswer {
  /** The answer that waits to be saved. */
  draft?: Draft
  /** What Campus Virtual had when the student began it (missing: kept by an older version). */
  base?: Base
  /** Sent without hearing back since then: found there, it is ours, not somebody else's. */
  sent?: Draft[]
  /** The answer as it is sent and as it is read, for when the attempt's time ran out meanwhile. */
  answer?: Answer
  said?: SaidAnswer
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

export function keepUnsaved(cmid: number, answers: UnsavedAnswers | null) {
  unsaved.set(cmid, answers)
  changed()
  return keepJson(unsavedKey(cmid), answers)
}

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
}

const HOUR = 3_600_000
/** Whether its time is worth counting down: it is timed, or ends within the hour. */
export const countsDown = (quiz: { endsAt: number | null; timed: boolean }, now: number) =>
  quiz.endsAt !== null && (quiz.timed || quiz.endsAt - now < HOUR)

/** The one that ends first comes first. */
let running: RunningQuiz[] = []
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
  void keepJson(RUNNING_KEY, sorted.length > 0 ? sorted : null)
}

export const setRunning = (quiz: RunningQuiz) =>
  setAll([...running.filter((other) => other.cmid !== quiz.cmid), quiz])

/** The attempt of this quiz ended, or was never running. */
export const notRunning = (cmid: number) => setAll(running.filter((quiz) => quiz.cmid !== cmid))

/** At the app's start: the attempts it was closed on. */
export async function recallRunning(): Promise<RunningQuiz[]> {
  const saved = await readJson<RunningQuiz[]>(RUNNING_KEY)
  if (saved && running.length === 0) setAll(saved)
  return running
}

export const runningQuizzes = () => running
export const useRunningQuizzes = () => useSyncExternalStore(subscribe, () => running)

/** Sign-out: nothing of an attempt stays for the next student. */
export async function forgetKept() {
  running = []
  unsaved.clear()
  changed()
  const keys = await AsyncStorage.getAllKeys().catch(() => [])
  await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(PREFIX))).catch(
    () => undefined,
  )
}
