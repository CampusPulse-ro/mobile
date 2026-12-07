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
  /** Week has laid out its calendar for this transition (its first visit mounts it now). */
  weekReady: boolean
}

let current: TabTransition | null = null
let nextId = 1
const listeners = new Set<() => void>()
const views = new Map<string, View>()
let todayDay: string | null = null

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
  register(key: string, view: View | null) {
    if (view) views.set(key, view)
    else views.delete(key)
  },
  view: (key: string) => views.get(key) ?? null,
  async start(from: string, to: string, variant: CalendarTransition, rowKeys: string[]) {
    const day = todayDay
    if (!day) return null
    const list = await measure(views.get('today:list') ?? null)
    const rows = new Map<string, Rect>()
    for (const key of rowKeys) {
      const r = await measure(views.get(`today:row:${key}`) ?? null)
      if (r) rows.set(key, r)
    }
    current = { id: nextId++, from, to, variant, day, list, rows, weekReady: false }
    emit()
    return current
  },
  /** Week's calendar is laid out and its pieces registered. */
  weekReady() {
    if (current && !current.weekReady) {
      current = { ...current, weekReady: true }
      emit()
    }
  },
  end() {
    current = null
    emit()
  },
}

export function useTabTransition(): TabTransition | null {
  return useSyncExternalStore(tabTransition.subscribe, tabTransition.get, tabTransition.get)
}
