/**
 * Campus Virtual connected in the same go as UPT (his product decision, 2026-12-08): right after
 * "Continue with UPT" signs in, or Profile's Link UPT links it, Campus Virtual's launch page opens
 * when the account has no working connection, with no separate Connect step. While its answer goes
 * to the API, `ConnectingAfterUpt` says so over the app. A refusal or a closed page just leaves it
 * unconnected: Profile offers Connect again, as before.
 */
import { useSyncExternalStore } from 'react'

import { api, unwrap } from '@/api/client'
import { queryClient } from '@/api/queryClient'

import { statusKey } from './api'
import { connectCampusVirtual } from './connect'

let connecting = false
const listeners = new Set<() => void>()

function set(next: boolean) {
  connecting = next
  listeners.forEach((listener) => listener())
}

let running = false

export async function connectAfterUpt(): Promise<void> {
  if (running) return
  running = true
  try {
    const status = unwrap(await api.GET('/me/campus-virtual'))
    if (status.connected) {
      queryClient.setQueryData(statusKey, status)
      return
    }
    // Only now the cover: an account already connected sees nothing of this.
    set(true)
    const result = await connectCampusVirtual()
    if (result.kind === 'connected') {
      queryClient.setQueryData(statusKey, result.status)
      // What was read without the connection (a "not connected" answer) is read again with it.
      void queryClient.resetQueries({
        predicate: (query) =>
          query.queryKey[0] === 'campusVirtual' && query.queryKey[1] !== statusKey[1],
      })
    } else void queryClient.invalidateQueries({ queryKey: statusKey })
  } catch {
    // Unreachable, or refused: Profile's Connect again is there.
    void queryClient.invalidateQueries({ queryKey: statusKey })
  } finally {
    running = false
    set(false)
  }
}

/** Whether the connect after a UPT sign-in or link is under way (the overlay shows). */
export function useConnectingAfterUpt(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => connecting,
  )
}
