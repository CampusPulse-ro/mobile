import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import { isUnreachable } from '@/api/client'
import { useMe } from '@/auth/account'

import {
  CampusVirtualError,
  CampusVirtualExpiredError,
  connect as connectAccount,
  getSiteInfo,
  type SiteInfo,
} from './index'
import {
  disconnectEverywhere,
  sendStoredToken,
  serverRefusal,
  type ServerOutcome,
} from './serverApi'

export type CampusVirtualState =
  | { status: 'loading' }
  | { status: 'disconnected' }
  | { status: 'connecting' }
  /** `server`: how handing the token to CampusPulse's server went, when there is something to say
   * (right after a connect, or a lasting refusal); null otherwise. */
  | { status: 'connected'; fullname: string; server: ServerOutcome | null }
  | { status: 'expired' }
  | { status: 'error'; problem: 'unreachable' | 'refused' }
  | { status: 'error'; problem: 'rejected'; code: string }

/** Why the student's Disconnect didn't happen: CampusPulse unreachable, or another failure. */
export type DisconnectProblem = 'unreachable' | 'failed'

function fromInfo(info: SiteInfo | null, server: ServerOutcome | null = null): CampusVirtualState {
  return info
    ? { status: 'connected', fullname: info.fullname, server }
    : { status: 'disconnected' }
}

function fromError(error: unknown): CampusVirtualState {
  if (error instanceof CampusVirtualExpiredError) return { status: 'expired' }
  if (error instanceof CampusVirtualError && error.kind === 'rejected') {
    return { status: 'error', problem: 'rejected', code: error.code }
  }
  return { status: 'error', problem: 'unreachable' }
}

/**
 * The Campus Virtual connection as a screen needs it: loading, error, empty and data. Connecting
 * also hands the token to CampusPulse's server, and Disconnect removes it there first
 * (`serverApi.ts`).
 */
export function useCampusVirtual() {
  const queryClient = useQueryClient()
  const me = useMe()
  const userId = me.data?.id ?? null
  const [state, setState] = useState<CampusVirtualState>({ status: 'loading' })
  const [disconnectProblem, setDisconnectProblem] = useState<DisconnectProblem | null>(null)
  // Deadlines and completion belong to the account: drop them when it changes.
  const forgetData = useCallback(
    () => void queryClient.resetQueries({ queryKey: ['campusVirtual'] }),
    [queryClient],
  )

  // The stored connection, read once when the screen mounts (the state starts as 'loading').
  useEffect(() => {
    let cancelled = false
    getSiteInfo().then(
      (info) => {
        if (!cancelled) setState(fromInfo(info))
      },
      (error: unknown) => {
        if (!cancelled) setState(fromError(error))
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  // A refusal the server gave for this phone's token earlier (another account, invalid) stays
  // on the card until the token changes.
  useEffect(() => {
    if (userId === null || state.status !== 'connected' || state.server !== null) return
    let cancelled = false
    void serverRefusal(userId).then((refusal) => {
      if (!cancelled && refusal) {
        setState((now) => (now.status === 'connected' ? { ...now, server: refusal } : now))
      }
    })
    return () => {
      cancelled = true
    }
  }, [userId, state])

  const reload = useCallback(async () => {
    try {
      setState(fromInfo(await getSiteInfo()))
    } catch (error) {
      setState(fromError(error))
    }
  }, [])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    void reload()
  }, [reload])

  const connect = useCallback(async () => {
    setState({ status: 'connecting' })
    setDisconnectProblem(null)
    try {
      const outcome = await connectAccount()
      if (outcome.kind === 'connected') {
        // The server gets it at once; the phone keeps its connection whatever it answers.
        setState(fromInfo(outcome.info, await sendStoredToken()))
        forgetData()
      } else if (outcome.kind === 'refused') setState({ status: 'error', problem: 'refused' })
      else await reload() // cancelled: show whatever is stored (maybe still connected)
    } catch (error) {
      setState(fromError(error))
    }
  }, [reload, forgetData])

  const disconnect = useCallback(async () => {
    setDisconnectProblem(null)
    try {
      await disconnectEverywhere()
    } catch (error) {
      setDisconnectProblem(isUnreachable(error) ? 'unreachable' : 'failed')
      return
    }
    setState({ status: 'disconnected' })
    forgetData()
  }, [forgetData])

  return { state, connect, disconnect, disconnectProblem, retry }
}
