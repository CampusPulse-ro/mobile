/**
 * Today ↔ Week (Sebastian's note 1, on a phone): switching between the two tabs, the day shown on
 * Today becomes its column in the week. The tabs layout starts a transition; Today registers its
 * class list and rows, Week its calendar, its day columns and its cells, each by key, so either
 * side can find where the other's pieces are on screen.
 *
 * `calendar`: the whole calendar grows out of today's column (a clip widening from the column to
 * the grid while the list fades). `cells`: today's rows fly into their cells while the grid fades
 * in. Both are kept until Sebastian has compared them (Profile → Design options on preview builds).
 */
import { useSyncExternalStore } from 'react'
import type { View } from 'react-native'

import { measure, type Rect } from '@/flight/store'
import { addDays } from '@/shared/timetable/dates'

export type CalendarTransition = 'calendar' | 'cells'

export interface TabTransition {
  id: number
  from: string
  to: string
  variant: CalendarTransition
  /** The date shown on Today, which becomes its column in the week. */
  day: string
  /** Today's class list, in the window. */
  list: Rect | null
  /** Today's rows by class key, in the window. */
  rows: Map<string, Rect>
}

let current: TabTransition | null = null
let nextId = 1
const listeners = new Set<() => void>()
const views = new Map<string, View>()
let todayDay: string | null = null
let weekMonday: string | null = null

function emit() {
  for (const l of listeners) l()
}

export const tabTransition = {
  get: () => current,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  /** Today says which day it shows (only that day becomes a column). */
  setToday(day: string | null) {
    todayDay = day
  },
  today: () => todayDay,
  /** Week says which week it shows: the transition runs only when Today's day is in it. */
  setWeek(monday: string | null) {
    weekMonday = monday
  },
  week: () => weekMonday,
  /** Today's registered rows of a day (class keys start with their date). */
  rowKeys(day: string): string[] {
    const out: string[] = []
    for (const key of views.keys()) {
      if (key.startsWith(`today:row:${day}`)) out.push(key.slice('today:row:'.length))
    }
    return out
  },
  register(key: string, view: View | null) {
    if (view) views.set(key, view)
    else views.delete(key)
  },
  view: (key: string) => views.get(key) ?? null,
  async start(from: string, to: string, variant: CalendarTransition) {
    const day = todayDay
    if (!day || !weekMonday || day < weekMonday || day > addDays(weekMonday, 6)) return null
    const rowKeys = tabTransition.rowKeys(day)
    const list = await measure(views.get('today:list') ?? null)
    const rows = new Map<string, Rect>()
    for (const key of rowKeys) {
      const r = await measure(views.get(`today:row:${key}`) ?? null)
      if (r) rows.set(key, r)
    }
    const id = nextId++
    current = { id, from, to, variant, day, list, rows }
    emit()
    // Never a stall: whatever happens, the transition is over after this long.
    setTimeout(() => {
      if (current?.id === id) tabTransition.end()
    }, 1500)
    return current
  },
  end() {
    current = null
    emit()
  },
}

/**
 * A view's rect once it has been laid out, asked every frame for up to `ms` (Week's first visit
 * mounts it right now); null when it isn't ready in time, and the switch falls back to a fade.
 */
export async function whenMeasured(view: () => View | null, ms = 300): Promise<Rect | null> {
  const until = Date.now() + ms
  for (;;) {
    const rect = await measure(view())
    if (rect || Date.now() > until) return rect
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
}

export function useTabTransition(): TabTransition | null {
  return useSyncExternalStore(tabTransition.subscribe, tabTransition.get, tabTransition.get)
}
