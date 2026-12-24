import { useSyncExternalStore } from 'react'

import type { SaidAnswer } from './kept'

/** An attempt that ended while its screen wasn't there: at the app's start, or elsewhere in the app. */
export interface EndedAttempt {
  cmid: number
  name: string
  /** `abandoned`: it doesn't count. */
  state: 'finished' | 'abandoned'
  /** What may not have got in; it stays on the quiz's own screen too. */
  missing: SaidAnswer[]
}

let ended: EndedAttempt[] = []
const listeners = new Set<() => void>()
function set(next: EndedAttempt[]) {
  ended = next
  for (const listener of listeners) listener()
}

export const tellEnded = (one: EndedAttempt) =>
  set([...ended.filter((other) => other.cmid !== one.cmid), one])
/** Read (`cmid`), or signed out. */
export const forgetEnded = (cmid?: number) =>
  set(cmid === undefined ? [] : ended.filter((one) => one.cmid !== cmid))

export const endedAttempts = () => ended
/** The one that wasn't told yet. */
export const useEnded = (): EndedAttempt | null =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    () => ended[0] ?? null,
  )
