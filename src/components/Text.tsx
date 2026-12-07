import { Text as NativeText, StyleSheet, useWindowDimensions, type TextProps } from 'react-native'

/**
 * React Native's `Text`, with `maxFontSizeMultiplier` capping the line height as well as the font
 * size. On Android's new architecture the cap reaches the font size only, so at a large system
 * font size a capped text got the full-size line height: taller lines, labels pushed out of their
 * boxes (the Week grid's cells and today's circle at 200 %). Use it, not React Native's, wherever a
 * text sets `maxFontSizeMultiplier`; without it, it is React Native's `Text`.
 */
export function Text({ maxFontSizeMultiplier, style, ...props }: TextProps) {
  const { fontScale } = useWindowDimensions()
  const lineHeight = maxFontSizeMultiplier ? StyleSheet.flatten(style)?.lineHeight : undefined
  const capped =
    lineHeight && maxFontSizeMultiplier && fontScale > maxFontSizeMultiplier
      ? { lineHeight: (lineHeight * maxFontSizeMultiplier) / fontScale }
      : null
  return (
    <NativeText
      {...props}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={capped ? [style, capped] : style}
    />
  )
}
