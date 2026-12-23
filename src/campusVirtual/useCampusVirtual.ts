import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'

import { isUnreachable } from '@/api/client'
import { meKey, useMe } from '@/auth/account'

import {
  disconnectCampusVirtual,
  statusKey,
  useCampusVirtualStatus,
  type CampusVirtualStatus,
} from './api'
import { connectCampusVirtual } from './connect'
import type { ConnectProblem } from './problems'

export type CampusVirtualState =
  | { status: 'loading' }
  | { status: 'disconnected' }
  | { status: 'connecting' }
  /** `until` (ms): the access lasts no longer. */
  | { status: 'connected'; fullname: string | null; until: number | null }
  /** The access has ended (Moodle refused the token), at `at` (ms) if known: connect again. */
  | { status: 'expired'; at: number | null }
  /** CampusPulse couldn't be asked. */
  | { status: 'error' }

/** Why the student's Disconnect didn't happen: CampusPulse unreachable, or another failure. */
export type DisconnectProblem = 'unreachable' | 'failed'

const ms = (at: string | null) => (at ? Date.parse(at) : null)

function stateOf(status: CampusVirtualStatus): CampusVirtualState {
  if (status.status === 'connected') {
    return {
      status: 'connected',
      fullname: status.moodleUser?.fullName ?? null,
      until: ms(status.expiresAt),
    }
  }
  return status.status === 'reconnect'
    ? { status: 'expired', at: ms(status.refusedAt) }
    : { status: 'disconnected' }
}

/**
 * The Campus Virtual connection as a screen needs it, from CampusPulse's API (`GET /me/campus-
 * virtual`): loading, connected (as whom), to connect again, not connected, or unknown. `connect`
 * runs Campus Virtual's sign-in and hands the answer to the API (`connect.ts`); a refusal lands in
 * `problem` for the screen's sheet. `disconnect` removes it on the server, for every device.
 */
export function useCampusVirtual() {
  const queryClient = useQueryClient()
  const me = useMe()
  const status = useCampusVirtualStatus({ enabled: me.data !== undefined })
  const [connecting, setConnecting] = useState(false)
  const [problem, setProblem] = useState<ConnectProblem | null>(null)
  const [disconnectProblem, setDisconnectProblem] = useState<DisconnectProblem | null>(null)

  // Everything read through the connection belongs to it: drop it when it changes.
  const forgetData = useCallback(
    () =>
      void queryClient.resetQueries({
        predicate: (query) =>
          query.queryKey[0] === 'campusVirtual' && query.queryKey[1] !== statusKey[1],
      }),
    [queryClient],
  )

  const connect = useCallback(async () => {
    setConnecting(true)
    setProblem(null)
    setDisconnectProblem(null)
    try {
      const result = await connectCampusVirtual()
      if (result.kind === 'connected') {
        queryClient.setQueryData(statusKey, result.status)
        forgetData()
      } else if (result.kind === 'problem') {
        setProblem(result.problem)
        // The account's links changed elsewhere (UPT unlinked on the web): show them as they are.
        if (result.problem === 'needs-upt' || result.problem === 'wrong-account') {
          void queryClient.invalidateQueries({ queryKey: meKey })
        }
      }
    } finally {
      setConnecting(false)
    }
  }, [queryClient, forgetData])

  const disconnect = useCallback(async () => {
    setDisconnectProblem(null)
    try {
      await disconnectCampusVirtual()
    } catch (error) {
      setDisconnectProblem(isUnreachable(error) ? 'unreachable' : 'failed')
      return
    }
    await queryClient.invalidateQueries({ queryKey: statusKey })
    forgetData()
  }, [queryClient, forgetData])

  const state: CampusVirtualState = connecting
    ? { status: 'connecting' }
    : status.data
      ? stateOf(status.data)
      : status.isError
        ? { status: 'error' }
        : { status: 'loading' }

  return {
    state,
    connect,
    disconnect,
    disconnectProblem,
    problem,
    clearProblem: () => setProblem(null),
    retry: () => void status.refetch(),
  }
}
