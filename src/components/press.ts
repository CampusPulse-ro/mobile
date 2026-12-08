import {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated'

import { springs } from '@/design/motion'

/**
 * D's press feedback for anything we draw (Android's ripple stays off so this is the only one):
 * the M3 state layer (the content colour at 12 %, `effectsFast`) and, for pill shapes, corners
 * that square off while pressed (`spatialFast`). Spread `handlers` on the Pressable, put `layer`
 * on an absolutely filled view of the content colour, and `shape` on the container.
 */
export function usePress({
  radius = 0,
  pressedRadius = radius,
}: { radius?: number; pressedRadius?: number } = {}) {
  const reduced = useReducedMotion()
  const shapeT = useSharedValue(0)
  const layerT = useSharedValue(0)
  const handlers = {
    onPressIn: () => {
      shapeT.set(reduced ? 1 : withSpring(1, springs.spatialFast))
      layerT.set(withSpring(1, springs.effectsFast))
    },
    onPressOut: () => {
      shapeT.set(reduced ? 0 : withSpring(0, springs.spatialFast))
      layerT.set(withSpring(0, springs.effectsFast))
    },
  }
  const shape = useAnimatedStyle(() => ({
    borderRadius: radius + (pressedRadius - radius) * shapeT.get(),
  }))
  const layer = useAnimatedStyle(() => ({ opacity: 0.12 * layerT.get() }))
  return { handlers, shape, layer }
}
