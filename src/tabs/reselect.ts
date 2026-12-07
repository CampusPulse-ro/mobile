import { useEffect, useRef } from 'react'

type Listener = () => void
const listeners = new Map<string, Set<Listener>>()

/** The nav bar says a tab was tapped while it was already shown. */
export function emitReselect(tab: string) {
  for (const l of listeners.get(tab) ?? []) l()
}

/** A tab's screen scrolls back to its top when its nav item is tapped again (M3, Android). */
export function useTabReselect(tab: string, onReselect: () => void) {
  const latest = useRef(onReselect)
  useEffect(() => {
    latest.current = onReselect
  })
  useEffect(() => {
    const listener = () => latest.current()
    const set = listeners.get(tab) ?? new Set<Listener>()
    set.add(listener)
    listeners.set(tab, set)
    return () => {
      set.delete(listener)
    }
  }, [tab])
}
