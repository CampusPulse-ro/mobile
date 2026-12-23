import { useIsFocused } from 'expo-router'
import { useEffect } from 'react'
import { cancelAnimation, type SharedValue } from 'react-native-reanimated'

/**
 * An animation that goes round for as long as its screen is the one shown. Behind another tab or
 * screen it stands still: it would be computed for every frame there too, with nobody to see it.
 * `loop` (a constant of its module) makes it, from `start`; `on`: whether it moves at all.
 */
export function useLoop(value: SharedValue<number>, start: number, loop: () => number, on = true) {
  const moves = useIsFocused() && on
  useEffect(() => {
    // Each round begins where the first one did.
    value.set(start)
    if (!moves) return
    value.set(loop())
    return () => cancelAnimation(value)
  }, [moves, value, start, loop])
}
