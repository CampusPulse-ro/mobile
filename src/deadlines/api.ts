/**
 * Campus Virtual's deadlines for the lists (Today's "Due soon", Deadlines), through CampusPulse's
 * API (`src/campusVirtual/api.ts`): read only while the API has a working connection, so a list
 * never asks for something it would be refused.
 */
import { useOnline } from '@/api/online'
import { useMe } from '@/auth/account'
import {
  useCampusVirtualDeadlines,
  useCampusVirtualStatus,
  type Deadline,
} from '@/campusVirtual/api'
import type { SavedQuery } from '@/components/SavedNotice'

/** What a list says about Campus Virtual under its rows, when anything. */
export type CampusVirtualLineState =
  | 'none'
  /** Not connected: connect it (on Profile). */
  | 'connect'
  /** Campus Virtual's access has ended: what was saved shows, and connecting again. */
  | 'expired'
  /** Nothing could be read (no copy to show). */
  | 'failed'
  /** Offline, and they were never read on this phone. */
  | 'missing'

export type CampusVirtualDeadlines = {
  /** The deadlines, while connected (a stored copy offline), or as they were at the end. */
  data: Deadline[] | undefined
  /** Still finding out whether there is a connection, or reading its deadlines. */
  pending: boolean
  line: CampusVirtualLineState
  /** Nothing of it could be read, or not any more: there may be more than the lists show. */
  unread: boolean
  /** When they were read (ms). */
  savedAt: number | undefined
  /** The deadlines' own query, for how old the copy is (`SavedNotice`); null while not connected. */
  query: SavedQuery | null
  refetch: () => Promise<unknown>
}

/** Campus Virtual's deadlines from the start of today, with the connection's state for the lists. */
export function useDeadlines(): CampusVirtualDeadlines {
  const me = useMe()
  const status = useCampusVirtualStatus({ enabled: me.data !== undefined })
  const connected = status.data?.connected === true
  const deadlines = useCampusVirtualDeadlines({ enabled: connected })

  const online = useOnline()

  let line: CampusVirtualLineState = 'none'
  if (status.data?.status === 'reconnect') line = 'expired'
  else if (status.data && !status.data.connected) line = 'connect'
  else if (!online && (!status.data || !deadlines.data)) line = 'missing'
  else if (!status.data && status.isError) line = 'failed'
  else if (connected && deadlines.isError && !deadlines.data) line = 'failed'

  return {
    data: connected || line === 'expired' ? deadlines.data : undefined,
    pending: status.isPending || (connected && deadlines.isPending),
    line,
    unread: line === 'failed' || line === 'missing' || line === 'expired',
    savedAt: deadlines.dataUpdatedAt || undefined,
    query: connected ? deadlines : null,
    refetch: () => Promise.all([status.refetch(), connected ? deadlines.refetch() : null]),
  }
}
