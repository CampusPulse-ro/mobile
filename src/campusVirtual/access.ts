/**
 * Campus Virtual gives access for 12 weeks at most. When it has ended (it refused the connection's
 * token) nothing can be read or sent until the student connects again; what the phone saved stays,
 * and says from when it is (`AccessEnded`).
 */
import { useEffect, useSyncExternalStore } from 'react'

import { useOnline } from '@/api/online'
import { showStored } from '@/api/queryClient'

import { useCampusVirtualStatus } from './api'

/** Whether what the phone saved is back in memory: queries that may not ask don't look for it. */
let shown = false
let showing = false
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
async function showKept() {
  if (showing) return
  showing = true
  await showStored('campusVirtual').catch(() => undefined)
  shown = true
  listeners.forEach((listener) => listener())
}

export interface AccessEnd {
  /** When it ended (ms), if that is known. */
  at: number | null
  /** What was saved is in memory by now: without it, there is nothing. */
  ready: boolean
}

/** The end of the access; null while there is access, or nothing is known. */
export function useAccessEnd({ enabled = true }: { enabled?: boolean } = {}): AccessEnd | null {
  const status = useCampusVirtualStatus({ enabled }).data
  const ended = enabled && status?.status === 'reconnect'
  const ready = useSyncExternalStore(subscribe, () => shown)
  useEffect(() => {
    if (ended) void showKept()
  }, [ended])
  return ended ? { at: status.refusedAt ? Date.parse(status.refusedAt) : null, ready } : null
}

/** Whether something can be sent to Campus Virtual now. */
export function useCanSend(): boolean {
  const online = useOnline()
  return useAccessEnd() === null && online
}
