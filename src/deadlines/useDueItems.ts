import { useMemo } from 'react'

import { useCampusVirtualAssignments } from '@/campusVirtual/api'
import { useNow } from '@/timetable/classes'

import { useDeadlines } from './api'
import { mergeDue } from './items'
import { useManualDeadlines } from './manual'

/**
 * Deadlines' and Today's rows: the student's own and Campus Virtual's. For Campus Virtual's
 * assignments it also reads their rules from the assignments list (the cut-off: past it, an
 * assignment is closed). Nothing saved from Campus Virtual shows once it isn't connected.
 */
export function useDueItems() {
  const now = useNow().getTime()
  const own = useManualDeadlines()
  const cv = useDeadlines()
  const anyAssignment = cv.data?.some((deadline) => deadline.module === 'assign') ?? false
  const list = useCampusVirtualAssignments({ enabled: anyAssignment })
  const cutoffs = useMemo(
    () =>
      new Map<number, number>(
        (list.data ?? []).flatMap((a): [number, number][] =>
          a.cutoffAt ? [[a.cmid, Date.parse(a.cutoffAt)]] : [],
        ),
      ),
    [list.data],
  )
  const items = mergeDue(own.data, cv.data, { cutoffs, now })
  return { items, own, cv, now }
}
