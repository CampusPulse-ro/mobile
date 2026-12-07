/** S8 only: which parts of a raised cell are drawn, to time each (the shadow, the SVG sheen). */
export type RaiseMode = 'all' | 'shadow' | 'sheen' | 'native' | 'flat'

export const raise = { shadow: true, sheen: true, native: false }

export function setRaise(mode: RaiseMode) {
  raise.shadow = mode === 'all' || mode === 'shadow'
  raise.sheen = mode === 'all' || mode === 'sheen' || mode === 'native'
  // Android's own view elevation instead of the blurred box shadow.
  raise.native = mode === 'native'
}
