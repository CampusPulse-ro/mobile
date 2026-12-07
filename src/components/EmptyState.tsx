import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import type { ShapeName } from '@/shared/shapes'
import { color, type } from '@/theme'

import { Icon, type IconName } from './Icon'
import { ShapeBadge } from './Shape'

/** What a screen shows when there is nothing (yet) (the web's `EmptyState`). */
export function EmptyState({
  icon,
  shape = 'softBurst',
  title,
  children,
  action,
}: {
  icon: IconName
  shape?: ShapeName
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <View style={styles.wrap}>
      <ShapeBadge shape={shape} size={96} fill={color.surfaceContainerHighest}>
        <Icon name={icon} size={40} color={color.primary} />
      </ShapeBadge>
      <Text style={[type.titleL, styles.title]} accessibilityRole="header">
        {title}
      </Text>
      {typeof children === 'string' ? (
        <Text style={[type.bodyM, styles.body]}>{children}</Text>
      ) : (
        children
      )}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingVertical: 24 },
  title: { color: color.onSurface, textAlign: 'center', marginTop: 8 },
  body: { color: color.onSurfaceVariant, textAlign: 'center' },
  action: { marginTop: 8 },
})
