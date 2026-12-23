/**
 * What the "Next class" widget says, from the timetable the app stored on the phone (the widget
 * runs without the app open and never calls the API): the class on now, or the next one.
 */
import { readStoredUnder } from '@/api/cacheStore'
import type { Occurrence } from '@/timetable/api'
import { campusClock, campusToday } from '@/timetable/dates'
import { daysFrom, minutesOf } from '@/shared/timetable/dates'
import { toClasses, type Cls } from '@/shared/timetable/model'

export type NextClass =
  | { kind: 'now'; c: Cls }
  | { kind: 'next'; c: Cls; days: number }
  | { kind: 'none' }
  | { kind: 'noData' }

export async function nextClass(at: Date = new Date()): Promise<NextClass> {
  const rows = await readStoredUnder(['me', 'timetable'])
  if (rows.length === 0) return { kind: 'noData' }
  const seen = new Set<string>()
  const occurrences: Occurrence[] = []
  for (const row of rows) {
    const data = row.data as { occurrences?: Occurrence[] } | null
    for (const o of data?.occurrences ?? []) {
      const key = `${o.date}|${o.startsAt}|${o.slotId ?? o.offeredSlotId ?? o.subjectId}`
      if (!seen.has(key)) {
        seen.add(key)
        occurrences.push(o)
      }
    }
  }
  const today = campusToday(at)
  const minutes = minutesOf(campusClock(at))
  const classes = toClasses(occurrences)
  const now = classes.find((c) => c.date === today && c.start <= minutes && minutes < c.end)
  if (now) return { kind: 'now', c: now }
  const next = classes.find((c) => c.date > today || (c.date === today && c.start > minutes))
  return next ? { kind: 'next', c: next, days: daysFrom(today, next.date) } : { kind: 'none' }
}

/** How long what the widget says stays true (ms): until the class starts or ends, or the day does. */
export function msToNextChange(state: NextClass, at: Date = new Date()): number {
  const now = minutesOf(campusClock(at))
  const until =
    state.kind === 'now'
      ? state.c.end
      : state.kind === 'next' && state.days === 0
        ? state.c.start
        : 24 * 60 // "tomorrow" and "in 3 days" count from today
  return (until - now) * 60_000 - (at.getTime() % 60_000)
}
