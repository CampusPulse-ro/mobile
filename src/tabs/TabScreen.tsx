import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { fade, springs } from '@/design/motion'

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
