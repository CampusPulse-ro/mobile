/**
 * Campus Virtual's deadlines for the lists (Today's "Due soon", Deadlines), through CampusPulse's
 * API (`src/campusVirtual/api.ts`): read only while the API has a working connection, so a list
 * never asks for something it would be refused.
 */
import { useMe } from '@/auth/account'
import {
  useCampusVirtualDeadlines,
  useCampusVirtualStatus,
  type Deadline,
} from '@/campusVirtual/api'

/** What a list says about Campus Virtual under its rows, when anything. */
export type CampusVirtualLineState =
  | 'none'
  /** Not connected: connect it (on Profile). */
  | 'connect'
  /** Campus Virtual refused the connection's token: connect again. */
  | 'expired'
  /** Nothing could be read (no copy to show). */
  | 'failed'
  /** A stored copy is shown; reading it again failed. */
  | 'refreshFailed'

export type CampusVirtualDeadlines = {
  /** The deadlines, while connected (a stored copy offline). */
  data: Deadline[] | undefined
  /** Still finding out whether there is a connection, or reading its deadlines. */
  pending: boolean
  line: CampusVirtualLineState
  refetch: () => Promise<unknown>
}

/** Campus Virtual's deadlines from the start of today, with the connection's state for the lists. */
export function useDeadlines(): CampusVirtualDeadlines {
  const me = useMe()
  const status = useCampusVirtualStatus({ enabled: me.data !== undefined })
  const connected = status.data?.connected === true
  const deadlines = useCampusVirtualDeadlines({ enabled: connected })

  let line: CampusVirtualLineState = 'none'
  if (status.data?.status === 'reconnect') line = 'expired'
  else if (status.data && !status.data.connected) line = 'connect'
  else if (!status.data && status.isError) line = 'failed'
  else if (connected && deadlines.isError) line = deadlines.data ? 'refreshFailed' : 'failed'

  return {
    data: connected ? deadlines.data : undefined,
    pending: status.isPending || (connected && deadlines.isPending),
    line,
    refetch: () => Promise.all([status.refetch(), connected ? deadlines.refetch() : null]),
  }
}
