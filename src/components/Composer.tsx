import { forwardRef, useState, type ReactNode } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { alpha } from '@/design/mix'
import { color, radius, space, type } from '@/theme'

import { IconButton } from './Button'
import { Icon, type IconName } from './Icon'
import { LoadingIndicator } from './Shape'
import { Text } from './Text'

const LINE = 24
/** It grows to eight lines, then scrolls inside itself. */
const MAX_LINES = 8

/**
 * Writing at the foot of a screen, on the keyboard (`mobile-d/05`: a reply, a message): a field that
 * grows with its text, an action before it (attach), and Send, whose name says where it goes. Enter
 * is a new line; only the button sends. Above it, what the text is about (`context`: replying to
 * someone, editing) with a way out, and anything staged with it (`children`). `note` says why it
 * can't be sent.
 */
export const Composer = forwardRef<
  TextInput,
  {
    label: string
    value: string
    onChange: (text: string) => void
    onSend: () => void
    /** Send's accessible name: where it goes. */
    sendLabel: string
    sendIcon?: IconName
    canSend: boolean
    sending?: boolean
    leading?: ReactNode
    context?: { icon: IconName; text: string; onClose?: () => void; closeLabel?: string } | null
    note?: string | null
    noteTone?: 'plain' | 'error'
    children?: ReactNode
    maxLength?: number
  }
>(function Composer(
  {
    label,
    value,
    onChange,
    onSend,
    sendLabel,
    sendIcon = 'send',
    canSend,
    sending = false,
    leading,
    context,
    note,
    noteTone = 'plain',
    children,
    maxLength,
  },
  ref,
) {
  const insets = useSafeAreaInsets()
  const [focused, setFocused] = useState(false)
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom + space.sm }]}>
      {context ? (
        <Animated.View
          key={context.text}
          entering={FadeIn.duration(150)}
          exiting={FadeOut.duration(90)}
          style={styles.context}
        >
          <Icon name={context.icon} size={18} color={color.primary} />
          <Text style={[type.labelL, styles.contextText]} numberOfLines={1}>
            {context.text}
          </Text>
          {context.onClose && context.closeLabel ? (
            <IconButton icon="close" label={context.closeLabel} onPress={context.onClose} />
          ) : null}
        </Animated.View>
      ) : null}
      {children}
      {note ? (
        <Text
          style={[type.bodyS, styles.note, noteTone === 'error' && styles.error]}
          accessibilityLiveRegion="polite"
        >
          {note}
        </Text>
      ) : null}
      <View style={styles.row}>
        {leading}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholder={label}
          placeholderTextColor={color.onSurfaceVariant}
          selectionColor={alpha(color.primary, 0.4)}
          cursorColor={color.primary}
          value={value}
          onChangeText={onChange}
          editable={!sending}
          multiline
          maxLength={maxLength}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[type.bodyL, styles.field, focused && styles.focused]}
          maxFontSizeMultiplier={2}
        />
        {sending ? (
          <View style={styles.sending}>
            <LoadingIndicator size={32} contained={false} tint={color.primary} />
          </View>
        ) : (
          <IconButton
            icon={sendIcon}
            label={sendLabel}
            onPress={onSend}
            disabled={!canSend}
            variant="filled"
          />
        )}
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  bar: {
    gap: space.xs,
    paddingTop: space.sm,
    paddingHorizontal: space.sm,
    backgroundColor: color.surfaceContainer,
  },
  context: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md },
  contextText: { flex: 1, color: color.onSurfaceVariant },
  note: { color: color.onSurfaceVariant, paddingHorizontal: space.md },
  error: { color: color.error },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xs },
  field: {
    flex: 1,
    minHeight: 48,
    maxHeight: LINE * MAX_LINES + 24,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
    borderRadius: radius.xl,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: color.surfaceContainerHighest,
    color: color.onSurface,
    textAlignVertical: 'center',
  },
  focused: { borderColor: color.primary },
  sending: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
})
