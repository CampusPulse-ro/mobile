import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  useReducedMotion,
  withSpring,
  type EntryExitAnimationFunction,
} from 'react-native-reanimated'

import { springs } from '@/design/motion'

/** How far a step travels on the X axis (M3's shared axis: a short slide with a fade). */
const SHIFT = 30

function enter(direction: 1 | -1, reduced: boolean): EntryExitAnimationFunction {
  return () => {
    'worklet'
    return {
      initialValues: { opacity: 0, transform: [{ translateX: reduced ? 0 : SHIFT * direction }] },
      animations: {
        opacity: withSpring(1, springs.effectsDefault),
        transform: [{ translateX: withSpring(0, springs.spatialDefault) }],
      },
    }
  }
}

/**
 * The step leaving only fades (fast). Its exit animation is the one it was last rendered with, a
 * render before the direction changed, so a slide could go the wrong way; the step coming in
 * carries the direction.
 */
const leave: EntryExitAnimationFunction = () => {
  'worklet'
  return {
    initialValues: { opacity: 1 },
    animations: { opacity: withSpring(0, springs.effectsFast) },
  }
}

/**
 * Steps of one flow on the shared X axis (the web's `Steps`): the next step comes in from the
 * right while the current one fades out, and from the left on the way back (`direction` -1). A
 * new `step` key swaps them; under "Remove animations" they only fade.
 */
export function Steps({
  step,
  direction,
  children,
}: {
  step: string
  direction: 1 | -1
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  return (
    <View style={styles.frame}>
      <Animated.View key={step} entering={enter(direction, reduced)} exiting={leave}>
        {children}
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({ frame: { overflow: 'hidden' } })
