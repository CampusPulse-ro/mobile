import { useEffect, useRef, useState } from 'react'
import { LinearTransition } from 'react-native-reanimated'

/**
 * A layout transition only for what the student just did (`move()` before the change): the groups
 * around a row that was ticked off or folded close up smoothly. New data lays out at once: with a
 * transition on it, a long list that grows in the background can keep its groups where they were,
 * one over the other.
 */
export function useMoving(): [layout: typeof LinearTransition | undefined, move: () => void] {
  const [moving, setMoving] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const move = () => {
    setMoving(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMoving(false), 1000)
  }
  return [moving ? LinearTransition : undefined, move]
}
