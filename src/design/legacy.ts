/**
 * The pre-D token names (`color.page`, `color.ink`, `type.bodySmall`…) mapped onto D's Material 3
 * roles, so a screen not yet rebuilt in D still renders in D's palette and type. New code imports
 * `@/theme`. This file goes when the last old screen does (CI fails on an import of it after that).
 */
import { color as m3, radius as m3Radius, space as m3Space, type as m3Type } from './tokens'

export const color = {
  page: m3.surface,
  raised: m3.surfaceContainer,
  sunken: m3.surfaceContainerLow,
  ink: m3.onSurface,
  inkSoft: m3.onSurface,
  inkMuted: m3.onSurfaceVariant,
  line: m3.outlineVariant,
  lineStrong: m3.outline,
  accent: m3.primary,
  warn: m3.tertiary,
  danger: m3.error,
  success: m3.success,
  onAccent: m3.onPrimary,
} as const

export const space = m3Space

export const radius = {
  sm: m3Radius.sm,
  md: m3Radius.md,
  lg: m3Radius.lg,
  pill: m3Radius.full,
} as const

export const type = {
  display: m3Type.headlineL,
  title: m3Type.headlineM,
  heading: m3Type.titleL,
  subtitle: m3Type.titleM,
  body: m3Type.bodyL,
  bodySmall: m3Type.bodyM,
  label: m3Type.labelL,
  caption: m3Type.bodyS,
} as const
