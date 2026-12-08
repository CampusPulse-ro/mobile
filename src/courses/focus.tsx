import { createContext, useContext, useRef, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'

import { color } from '@/theme'

import type { Item } from './api'
import { leavesOf } from './model'

/** Where a course page goes when it opens on a search result: a section, or an item. */
export type FocusTarget = { kind: 'section'; id: number } | { kind: 'item'; cmid: number }

interface Focus {
  target: FocusTarget | null
  /** A new value for every new trip, so the same result found twice goes there again. */
  trip: string
  /** The target's view is on screen (again): the page scrolls to it, then it flashes. */
  onTarget: (view: View, flash: () => void) => void
}

const CourseFocus = createContext<Focus>({ target: null, trip: '', onTarget: () => undefined })

export const CourseFocusProvider = CourseFocus.Provider

export function useCourseFocus() {
  return useContext(CourseFocus)
}

/** Whether a section with these items is, or holds, the target (so it opens). */
export function holdsTarget(target: FocusTarget | null, sectionId: number, items: Item[]): boolean {
  if (!target) return false
  if (target.kind === 'item') return leavesOf(items).some((item) => item.cmid === target.cmid)
  const holds = (id: number, list: Item[]): boolean =>
    id === target.id ||
    list.some(
      (item) => item.subsection !== null && holds(item.subsection.id, item.subsection.items),
    )
  return holds(sectionId, items)
}

/**
 * Marks the target among a page's rows: the rest render as they are; the target is wrapped so the
 * page can find it, and flashes once it is there (the web's 2 s primary ring).
 */
export function Focusable({
  section,
  cmid,
  corner = 0,
  children,
}: {
  section?: number
  cmid?: number
  /** The flash's corner radius (a list row's come from its list). */
  corner?: number
  children: ReactNode
}) {
  const { target, trip, onTarget } = useCourseFocus()
  const mine =
    target !== null && (target.kind === 'section' ? target.id === section : target.cmid === cmid)
  if (!mine) return children
  return (
    <Target key={trip} onTarget={onTarget} corner={corner}>
      {children}
    </Target>
  )
}

function Target({
  onTarget,
  corner,
  children,
}: {
  onTarget: Focus['onTarget']
  corner: number
  children: ReactNode
}) {
  const ref = useRef<View>(null)
  const flash = useSharedValue(0)
  const layer = useAnimatedStyle(() => ({ opacity: flash.get() }))
  // Reported on every layout: the page waits for the layout to settle before going.
  return (
    <View
      ref={ref}
      collapsable={false}
      onLayout={() => {
        if (!ref.current) return
        onTarget(ref.current, () => {
          flash.set(0.24)
          flash.set(
            withDelay(400, withTiming(0, { duration: 1600, easing: Easing.in(Easing.ease) })),
          )
        })
      }}
    >
      {children}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.flash, { borderRadius: corner }, layer]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  flash: { backgroundColor: color.primary, opacity: 0 },
})
