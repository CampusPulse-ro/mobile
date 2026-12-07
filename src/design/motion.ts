/**
 * Prototype D's motion: M3 Expressive springs, the same numbers as the web's `src/design/motion.ts`
 * (damping ratio ζ and stiffness k from the M3 spec), as Reanimated spring configs with
 * `damping = 2ζ√k`, mass 1.
 *
 * Spatial springs move things (position, size, shape) and may overshoot a little; effects springs
 * change colour and opacity and never overshoot. Under Android's "Remove animations" every spatial
 * movement becomes `fade` (a component that moves something itself checks `useReducedMotion()`).
 */
import { Easing, type WithSpringConfig, type WithTimingConfig } from 'react-native-reanimated'

function spring(dampingRatio: number, stiffness: number): WithSpringConfig {
  return { stiffness, damping: 2 * dampingRatio * Math.sqrt(stiffness), mass: 1 }
}

export const springs = {
  /** Chips, small containers, the segment thumb, the nav indicator, a dragged row settling. */
  spatialFast: spring(0.6, 800),
  /** Screens growing from a row (flights), sheets, pagers, layout reflow. */
  spatialDefault: spring(0.8, 380),
  /** The shape badge's turn. */
  spatialSlow: spring(0.8, 200),
  /** Press states, small fades, toolbar hide and show. */
  effectsFast: spring(1, 3800),
  /** Content fading in after a flight, scrims, exits, cross-fades. */
  effectsDefault: spring(1, 1600),
  /** A surface's colour settling (a flight's fill). */
  effectsSlow: spring(1, 800),
} as const

export type SpringName = keyof typeof springs

/** The reduced-motion form of every spatial movement, and things that only fade. */
export const fade: WithTimingConfig = { duration: 150, easing: Easing.bezier(0.2, 0, 0, 1) }
