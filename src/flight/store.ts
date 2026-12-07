/**
 * The Flight layer's state (D's container transform, built the web's way: a copy flies, then
 * hands over to the screen). One flight at a time: where it started (the tapped row's rect, fill
 * and corner radius), what it is doing, and the views it may land back on, by key.
 */
import { useSyncExternalStore, type ReactNode } from 'react'
import type { View } from 'react-native'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface FlightOrigin {
  /** The row's key: the row stays empty while its screen is open, and the close lands on it. */
  key: string
  rect: Rect
  radius: number
  fill: string
  /** A copy of the row's content, drawn in the flight while it grows (then faded out). */
  content?: ReactNode
  /**
   * Subscribes to the row's screen appearing again (`useFlightOrigin`): a close shrinks home only
   * then. Without it, a close waits for the destination screen to unmount, which is a little early.
   */
  whenBack?: (listener: () => void) => () => void
}

export type FlightPhase = 'opening' | 'open' | 'closing'

export interface Flight {
  origin: FlightOrigin
  /** The destination's surface colour, which the fill settles to. */
  toFill: string
  /** The destination's corner radius when landed (0 for a full screen). */
  toRadius: number
  /** Where it lands (full screen when absent). */
  to: Rect | null
  phase: FlightPhase
  /** Called once at about 60 % of the growth: push the screen, with no animation of its own. */
  onHandOver?: () => void
  /** The destination screen has laid out: the flight may fade and reveal it. */
  landed: boolean
  /** Closing: the destination screen is gone (unmounted), so the surface may shrink home. */
  away: boolean
  /** Counter so a new flight restarts the host's animation. */
  id: number
}

let flight: Flight | null = null
let nextId = 1
const listeners = new Set<() => void>()
const origins = new Map<string, View>()

function emit() {
  for (const l of listeners) l()
}

function set(next: Flight | null) {
  flight = next
  emit()
}

export const flights = {
  get: () => flight,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  /** A row registers its view, so a close can land on it again (re-measured: lists scroll). */
  register(key: string, view: View | null) {
    if (view) origins.set(key, view)
    else origins.delete(key)
  },
  view: (key: string) => origins.get(key) ?? null,
  open(spec: {
    origin: FlightOrigin
    toFill: string
    toRadius?: number
    to?: Rect | null
    onHandOver: () => void
  }) {
    set({
      origin: spec.origin,
      toFill: spec.toFill,
      toRadius: spec.toRadius ?? 0,
      to: spec.to ?? null,
      phase: 'opening',
      onHandOver: spec.onHandOver,
      landed: false,
      away: false,
      id: nextId++,
    })
  },
  /** The destination laid out: the flight can fade away over it. */
  land() {
    if (flight && !flight.landed) set({ ...flight, landed: true })
  },
  /** The growth and the fade are done: the screen is on its own. */
  opened() {
    if (flight && flight.phase === 'opening') set({ ...flight, phase: 'open' })
  },
  /**
   * Back from the destination: the host covers the screen with the flight surface, `pop` reveals
   * the previous screen beneath with no animation, and once the destination is gone (`away`: the
   * origin's screen appeared again, or the destination unmounted) the surface shrinks into the
   * row's current rect (`rect`, re-measured), or fades if the row is gone.
   */
  close(spec: { pop: () => void; rect: Rect | null; fill: string }) {
    if (!flight) {
      spec.pop()
      return
    }
    set({
      ...flight,
      phase: 'closing',
      // The surface starts as the screen (`toFill`, kept) and ends as the row (`fill`): the
      // host runs the fill backwards. Setting `toFill` to the row's fill drew the whole screen in
      // the row's colour for the first frames of the close (Profile: a full-screen blue flash).
      origin: { ...flight.origin, rect: spec.rect ?? flight.origin.rect, fill: spec.fill },
      onHandOver: spec.pop,
      landed: spec.rect != null,
      away: false,
      id: nextId++,
    })
  },
  /** The destination screen is gone (or a fallback gave up waiting): a closing flight goes home. */
  away() {
    if (flight && flight.phase === 'closing' && !flight.away) set({ ...flight, away: true })
  },
  /** The destination screen unmounted: enough for a flight whose origin can't tell `whenBack`. */
  unmounted() {
    if (flight && !flight.origin.whenBack) flights.away()
  },
  clear() {
    set(null)
  },
}

export function useFlight(): Flight | null {
  return useSyncExternalStore(flights.subscribe, flights.get, flights.get)
}

/** Whether this row is the origin of an open screen (its place stays empty, as D's `CellPanel`). */
export function useFlightHole(key: string): boolean {
  const f = useFlight()
  return f != null && f.origin.key === key
}

/** A view's rect in the window, or null when it isn't laid out. */
export function measure(view: View | null): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!view) {
      resolve(null)
      return
    }
    view.measureInWindow((x, y, width, height) => {
      resolve(width > 0 && height > 0 ? { x, y, width, height } : null)
    })
  })
}
