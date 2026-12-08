import { useEffect, useRef } from 'react'
import { StyleSheet, Text, View, type TextStyle } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated'

import { springs } from '@/design/motion'

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

/**
 * A number whose digits roll to their new value (the web's NumberFlow, by hand): each digit is a
 * column of 0–9 moved to its value (`spatialDefault`), tabular, so the width never jumps. Under
 * "Remove animations" the digits change in place. Decorative: the card says the number in words.
 * Never scaled with the system font size: the column moves in steps of `lineHeight`, and Android
 * scales a text's line height even past `maxFontSizeMultiplier` (at 130 % the digits slid out of
 * their slots). The badge it sits in is a fixed size anyway.
 */
export function NumberRoll({ value, style }: { value: number; style: TextStyle }) {
  const text = String(Math.max(0, Math.round(value)))
  const lineHeight = style.lineHeight ?? (style.fontSize ?? 16) * 1.1
  return (
    <View
      style={styles.row}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {text.split('').map((digit, i) => (
        <Digit key={text.length - i} digit={Number(digit)} style={style} lineHeight={lineHeight} />
      ))}
    </View>
  )
}

function Digit({
  digit,
  style,
  lineHeight,
}: {
  digit: number
  style: TextStyle
  lineHeight: number
}) {
  const reduced = useReducedMotion()
  const y = useSharedValue(-digit * lineHeight)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    y.set(reduced ? -digit * lineHeight : withSpring(-digit * lineHeight, springs.spatialDefault))
  }, [digit, lineHeight, reduced, y])
  const column = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }))
  return (
    <View style={[styles.clip, { height: lineHeight }]}>
      {/* The widest digit sizes the box, so the column never changes width. */}
      <Text style={[style, styles.ghost, { lineHeight }]} allowFontScaling={false}>
        {'0'}
      </Text>
      <Animated.View style={[styles.column, column]}>
        {DIGITS.map((d) => (
          <Text key={d} style={[style, { lineHeight }]} allowFontScaling={false}>
            {d}
          </Text>
        ))}
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  clip: { overflow: 'hidden' },
  ghost: { opacity: 0 },
  column: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
})
