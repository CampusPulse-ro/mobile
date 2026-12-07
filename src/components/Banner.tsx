import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { color, radius, type } from '@/theme'

import { IconButton } from './Button'
import { Icon, type IconName } from './Icon'

export type BannerTone = 'info' | 'success' | 'error' | 'warning'

const TONE: Record<BannerTone, { bg: string; ink: string; icon: IconName }> = {
  info: { bg: color.surfaceContainerHigh, ink: color.onSurface, icon: 'info' },
  success: { bg: color.successContainer, ink: color.onSuccessContainer, icon: 'checkCircle' },
  error: { bg: color.errorContainer, ink: color.onErrorContainer, icon: 'error' },
  warning: { bg: color.liveQuiet, ink: color.onLiveQuiet, icon: 'warning' },
}

/** A message in the page (the web's `Banner`), with an optional action and a close button. */
export function Banner({
  tone = 'info',
  icon,
  title,
  children,
  action,
  onDismiss,
  dismissLabel,
  alert = false,
}: {
  tone?: BannerTone
  icon?: IconName
  title?: string
  children?: ReactNode
  action?: ReactNode
  onDismiss?: () => void
  dismissLabel?: string
  /** Read out when it appears (an error the student is waiting on). */
  alert?: boolean
}) {
  const t = TONE[tone]
  return (
    <View
      style={[styles.banner, { backgroundColor: t.bg }]}
      accessibilityLiveRegion={alert ? 'polite' : 'none'}
    >
      <View style={styles.top}>
        <View style={styles.icon}>
          <Icon name={icon ?? t.icon} color={t.ink} size={20} />
        </View>
        <View style={styles.body}>
          {title ? (
            <Text style={[type.titleS, { color: t.ink }]} accessibilityRole="header">
              {title}
            </Text>
          ) : null}
          {typeof children === 'string' ? (
            <Text style={[type.bodyM, { color: t.ink }]}>{children}</Text>
          ) : (
            children
          )}
        </View>
        {onDismiss && dismissLabel ? (
          <View style={styles.close}>
            <IconButton icon="close" label={dismissLabel} onPress={onDismiss} tint={t.ink} />
          </View>
        ) : null}
      </View>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  banner: { borderRadius: radius.lgInc, padding: 16, gap: 8 },
  top: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  icon: { paddingTop: 2 },
  body: { flex: 1, gap: 2 },
  close: { marginTop: -10, marginRight: -10 },
  action: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginRight: -8,
    marginBottom: -4,
  },
})
