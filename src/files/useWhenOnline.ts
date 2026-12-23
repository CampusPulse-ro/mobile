import { onlineManager } from '@tanstack/react-query'
import { useEffect } from 'react'

/** Tries again when the connection comes back, for a file that `waits` for one. */
export function useWhenOnline(waits: boolean, retry: () => void) {
  useEffect(() => {
    if (!waits) return
    return onlineManager.subscribe((online) => {
      if (online) retry()
    })
  }, [waits, retry])
}
