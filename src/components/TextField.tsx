import { forwardRef, useState } from 'react'
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native'

import { alpha } from '@/design/mix'
import { color, radius, type } from '@/theme'

import { useSecure } from './secure'
import { Text } from './Text'

/**
 * D's text field (the web's `TextField`): the label above a filled tonal box; focus draws a 2 dp
 * primary edge, an error a 2 dp error edge; the hint or the error below, tied to the field for
 * TalkBack (the error is announced when it appears).
 */
export const TextField = forwardRef<
  TextInput,
  Omit<TextInputProps, 'style'> & {
    label: string
    /** The question above says it already: only TalkBack hears the label. */
    labelHidden?: boolean
    hint?: string
    error?: string | null
    /** Inside a dialog or a sheet (already a container): the box takes the next tone up. */
    raised?: boolean
    multiline?: boolean
    /** Code. */
    monospaced?: boolean
  }
>(function TextField(
  {
    label,
    labelHidden = false,
    hint,
    error,
    raised = false,
    multiline = false,
    monospaced = false,
    editable = true,
    onFocus,
    onBlur,
    ...rest
  },
  ref,
) {
  const [focused, setFocused] = useState(false)
  const secure = useSecure()
  const edge = error ? color.error : focused ? color.primary : 'transparent'
  return (
    <View style={styles.wrap}>
      {labelHidden ? null : (
        <Text style={[type.labelL, styles.label]} maxFontSizeMultiplier={1.5}>
          {label}
        </Text>
      )}
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        editable={editable}
        multiline={multiline}
        contextMenuHidden={secure}
        placeholderTextColor={color.onSurfaceVariant}
        selectionColor={alpha(color.primary, 0.4)}
        cursorColor={color.primary}
        onFocus={(e) => {
          setFocused(true)
          onFocus?.(e)
        }}
        onBlur={(e) => {
          setFocused(false)
          onBlur?.(e)
        }}
        style={[
          type.bodyL,
          styles.box,
          {
            backgroundColor: !editable
              ? alpha(color.onSurface, 0.04)
              : raised
                ? color.surfaceContainerHighest
                : color.surfaceContainerHigh,
            borderColor: edge,
            color: editable ? color.onSurface : alpha(color.onSurface, 0.38),
          },
          multiline && styles.multiline,
          monospaced && styles.code,
        ]}
        {...rest}
      />
      {error ? (
        <Text style={[type.bodyS, styles.error]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={[type.bodyS, styles.hint]}>{hint}</Text>
      ) : null}
    </View>
  )
})

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { color: color.onSurfaceVariant },
  box: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: radius.lg,
    borderWidth: 2,
  },
  code: { fontFamily: 'RobotoMono-Regular', fontSize: 14, lineHeight: 20 },
  multiline: { minHeight: 120, textAlignVertical: 'top' },
  hint: { color: color.onSurfaceVariant, paddingHorizontal: 4 },
  error: { color: color.error, paddingHorizontal: 4 },
})
