import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated from 'react-native-reanimated'

import { alpha } from '@/design/mix'
import { color, radius, type } from '@/theme'

import { Icon, type IconName } from './Icon'
import { usePress } from './press'
import { LoadingIndicator } from './Shape'
import { Text } from './Text'

export type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text' | 'danger' | 'textDanger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const LOOK: Record<ButtonVariant, { bg: string; ink: string; edge?: string }> = {
  filled: { bg: color.primary, ink: color.onPrimary },
  tonal: { bg: color.secondaryContainer, ink: color.onSecondaryContainer },
  outlined: { bg: 'transparent', ink: color.onSurfaceVariant, edge: color.outlineVariant },
  text: { bg: 'transparent', ink: color.primary },
  danger: { bg: color.errorContainer, ink: color.onErrorContainer },
  textDanger: { bg: 'transparent', ink: color.error },
}

const SIZE: Record<ButtonSize, { height: number; pad: number; icon: number }> = {
  sm: { height: 32, pad: 16, icon: 18 },
  md: { height: 40, pad: 24, icon: 18 },
  lg: { height: 56, pad: 28, icon: 20 },
}

/**
 * An M3 Expressive button (the web's `Button`): a pill whose corners square off while pressed.
 * `loading` puts the shape loading indicator where the icon was, keeps the label (so the size
 * doesn't jump) and blocks presses. 48 dp touch target. Its label is its accessible name.
 */
export function Button({
  label,
  onPress,
  variant = 'filled',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  style,
  accessibilityHint,
  children,
}: {
  label: string
  onPress?: () => void
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: IconName
  loading?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityHint?: string
  /** Replaces the label's text (the label stays the accessible name). */
  children?: ReactNode
}) {
  const s = SIZE[size]
  const look = LOOK[variant]
  const off = disabled && !loading
  const ink = off ? alpha(color.onSurface, 0.38) : look.ink
  const bg =
    off && (variant === 'filled' || variant === 'tonal' || variant === 'danger')
      ? alpha(color.onSurface, 0.12)
      : look.bg
  const textual = variant === 'text' || variant === 'textDanger'
  const press = usePress({ radius: s.height / 2, pressedRadius: radius.sm })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      hitSlop={s.height < 48 ? (48 - s.height) / 2 : undefined}
      {...press.handlers}
      style={style}
    >
      <Animated.View
        style={[
          styles.button,
          {
            minHeight: s.height,
            paddingHorizontal: textual ? 12 : s.pad,
            backgroundColor: bg,
            borderRadius: s.height / 2,
          },
          look.edge ? { borderWidth: 1, borderColor: look.edge } : null,
          press.shape,
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink }, press.layer]} />
        {loading ? (
          <LoadingIndicator contained={false} size={s.icon} tint={ink} />
        ) : icon ? (
          <Icon name={icon} size={s.icon} color={ink} />
        ) : null}
        {children ?? (
          <Text
            style={[size === 'lg' ? styles.labelLg : type.labelL, { color: ink }]}
            maxFontSizeMultiplier={1.5}
          >
            {label}
          </Text>
        )}
      </Animated.View>
    </Pressable>
  )
}

/**
 * An M3 icon button (the web's `IconButton`): a 40 dp circle with a 48 dp touch target, corners
 * squaring off while pressed. `label` is read out (there is no visible text).
 */
export function IconButton({
  icon,
  label,
  onPress,
  variant = 'standard',
  size = 'md',
  tint,
  disabled = false,
  selected,
}: {
  icon: IconName
  label: string
  onPress?: () => void
  variant?: 'standard' | 'tonal' | 'filled'
  size?: 'md' | 'lg'
  tint?: string
  disabled?: boolean
  /** A toggle (star, mute): announced as selected. */
  selected?: boolean
}) {
  const d = size === 'lg' ? 48 : 40
  const ink =
    tint ??
    (variant === 'tonal'
      ? color.onSecondaryContainer
      : variant === 'filled'
        ? color.onPrimary
        : color.onSurfaceVariant)
  const bg =
    variant === 'tonal'
      ? color.secondaryContainer
      : variant === 'filled'
        ? color.primary
        : 'transparent'
  const press = usePress({ radius: d / 2, pressedRadius: radius.sm })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={(48 - d) / 2}
      {...press.handlers}
    >
      <Animated.View
        style={[
          styles.icon,
          {
            width: d,
            height: d,
            borderRadius: d / 2,
            backgroundColor: bg,
            opacity: disabled ? 0.38 : 1,
          },
          press.shape,
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink }, press.layer]} />
        <Icon name={icon} color={ink} />
      </Animated.View>
    </Pressable>
  )
}

/** A view that keeps a button row's buttons apart (8 dp), right-aligned like M3 dialogs. */
export function ButtonRow({ children, start = false }: { children: ReactNode; start?: boolean }) {
  return <View style={[styles.row, start && styles.rowStart]}>{children}</View>
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    overflow: 'hidden',
  },
  labelLg: { ...type.labelL, fontSize: 16, lineHeight: 24 },
  icon: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  row: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 },
  rowStart: { justifyContent: 'flex-start' },
})
