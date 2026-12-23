/**
 * What the phone saved of Campus Virtual, back in memory once the access has ended: a query that
 * may not ask anything doesn't look for its stored copy. Read once for each end, because the memory
 * may have dropped some of it by the next one.
 */
import { showStored } from '@/api/queryClient'

/** The end it was read for (`refusedAt`); null: the access works, or nobody is signed in. */
let readFor: string | null = null
let ready = false
const listeners = new Set<() => void>()
export const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
/** Whether everything that was saved is in memory: what isn't there now isn't on the phone. */
export const isShown = () => ready

function set(end: string | null, now: boolean) {
  readFor = end
  if (ready === now) return
  ready = now
  listeners.forEach((listener) => listener())
}

/** The access ended at `end`: reads it, once. */
export async function showKept(end: string): Promise<void> {
  if (readFor === end) return
  set(end, false)
  await showStored('campusVirtual').catch(() => undefined)
  // Connected again, or signed out, while it was read.
  if (readFor === end) set(end, true)
}

/** Connected again, or signed out: the next end reads it afresh. */
export const forgetShown = () => set(null, false)
