/**
 * What the phone keeps of a running attempt, so nothing is lost when Android ends the app: the
 * answers Campus Virtual doesn't have yet, and which attempt is running (the way back to it).
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSyncExternalStore } from 'react'

import type { Draft } from './draft'

const RUNNING_KEY = 'campuspulse.quiz.running'
const waitingKey = (attemptId: number) => `campuspulse.quiz.waiting.${attemptId}`

export async function readWaiting(attemptId: number): Promise<Record<number, Draft>> {
  const saved = await AsyncStorage.getItem(waitingKey(attemptId)).catch(() => null)
  return saved ? (JSON.parse(saved) as Record<number, Draft>) : {}
}

export async function keepWaiting(attemptId: number, drafts: Record<number, Draft>) {
  await (
    Object.keys(drafts).length > 0
      ? AsyncStorage.setItem(waitingKey(attemptId), JSON.stringify(drafts))
      : AsyncStorage.removeItem(waitingKey(attemptId))
  ).catch(() => undefined)
}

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
}

const HOUR = 3_600_000
/** Whether its time is worth counting down: it is timed, or ends within the hour. */
export const countsDown = (quiz: { endsAt: number | null; timed: boolean }, now: number) =>
  quiz.endsAt !== null && (quiz.timed || quiz.endsAt - now < HOUR)

let running: RunningQuiz | null = null
const listeners = new Set<() => void>()
const subscribe = (changed: () => void) => {
  listeners.add(changed)
  return () => void listeners.delete(changed)
}

export function setRunning(next: RunningQuiz | null) {
  if (JSON.stringify(next) === JSON.stringify(running)) return
  running = next
  for (const changed of listeners) changed()
  void (
    next
      ? AsyncStorage.setItem(RUNNING_KEY, JSON.stringify(next))
      : AsyncStorage.removeItem(RUNNING_KEY)
  ).catch(() => undefined)
}

/** The attempt of this quiz ended, or was never running. */
export const notRunning = (cmid: number) => {
  if (running?.cmid === cmid) setRunning(null)
}

/** At the app's start: the attempt it was closed on. */
export async function recallRunning(): Promise<RunningQuiz | null> {
  const saved = await AsyncStorage.getItem(RUNNING_KEY).catch(() => null)
  if (saved && !running) setRunning(JSON.parse(saved) as RunningQuiz)
  return running
}

export const runningQuiz = () => running
export const useRunningQuiz = () => useSyncExternalStore(subscribe, () => running)

/** Sign-out: nothing of an attempt stays for the next student. */
export async function forgetKept() {
  running = null
  for (const changed of listeners) changed()
  const keys = await AsyncStorage.getAllKeys().catch(() => [])
  await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith('campuspulse.quiz.'))).catch(
    () => undefined,
  )
}
