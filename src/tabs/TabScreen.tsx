import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { fade, springs } from '@/design/motion'

import { tabTransition } from './transition'

/**
 * One tab, kept mounted after its first visit (laid out, hidden and out of TalkBack's reach while
 * another is shown). Switching tabs is M3's fade-through: the outgoing tab fades out
 * (`effectsFast`), the incoming fades in (`effectsDefault`) and scales 0.96 → 1 (`spatialDefault`).
 * Under "Remove animations" both just fade.
 */
export function TabScreen({
  name,
  focused,
  children,
}: {
  name: string
  focused: boolean
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  const opacity = useSharedValue(focused ? 1 : 0)
  const scale = useSharedValue(1)
  const [visited, setVisited] = useState(focused)
  if (focused && !visited) setVisited(true)
  // The tab the app opens on just appears; only switches animate.
  const first = useRef(true)

  useEffect(() => {
    if (first.current) {
      first.current = false
      if (focused) return
    }
    // Today ↔ Week: Week shows at once and runs its own reveal (or fold) while Today fades under
    // it. Back to Today: Today fades in at once under the folding calendar, and Week goes as the
    // fold ends (on the Galaxy the fold took ~0.2 s; later, the folded column sat on Today's row).
    const t = tabTransition.get()
    const special = t != null && !reduced && (t.to === name || t.from === name)
    if (special && focused && name === 'week') {
      scale.set(1)
      opacity.set(1)
      return
    }
    if (special && focused && name === 'index') {
      scale.set(1)
      opacity.set(withSpring(1, springs.effectsDefault))
      return
    }
    if (special && !focused && name === 'week') {
      opacity.set(withDelay(150, withSpring(0, springs.effectsFast)))
      return
    }
    if (special && !focused && name === 'index') {
      // Today fades out under Week (see-through meanwhile) as Week's title takes its title's place.
      opacity.set(withSpring(0, springs.effectsDefault))
      return
    }
    if (focused) {
      if (reduced) {
        scale.set(1)
        opacity.set(withTiming(1, fade))
      } else {
        opacity.set(0)
        scale.set(0.96)
        opacity.set(withSpring(1, springs.effectsDefault))
        scale.set(withSpring(1, springs.spatialDefault))
      }
    } else {
      opacity.set(reduced ? withTiming(0, fade) : withSpring(0, springs.effectsFast))
    }
  }, [focused, reduced, opacity, scale, name])

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ scale: scale.get() }],
  }))
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, style, !visited && styles.hidden]}
      pointerEvents={focused ? 'auto' : 'none'}
      importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!focused}
    >
      {children}
    </Animated.View>
  )
}

const styles = StyleSheet.create({ hidden: { opacity: 0 } })
