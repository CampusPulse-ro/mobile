import { memo } from 'react'
import Svg, { Path } from 'react-native-svg'

import { iconPaths, type IconName } from './icons'

export type { IconName }

/**
 * A Material Symbols Rounded icon, tinted by `color`. Decorative: hidden from TalkBack, so the text
 * or the accessibility label next to it says what it means. 24 dp by default (20 in chips, 18 in
 * dense rows).
 */
export const Icon = memo(function Icon({
  name,
  size = 24,
  color,
}: {
  name: IconName
  size?: number
  color: string
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 -960 960 960"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path d={iconPaths[name]} fill={color} />
    </Svg>
  )
})
