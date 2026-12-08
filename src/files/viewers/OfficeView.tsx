import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/Button'
import { LoadingIndicator } from '@/components/Shape'
import { Text } from '@/components/Text'
import { color, space, type } from '@/theme'

import { officeShape } from '../kinds'
import type { ConversionEnd, ConversionStatus } from '../preview'

/** Why a preview ended without a PDF, in words (`conversion-*` problems' reasons). */
export function useEndMessage() {
  const { t } = useTranslation()
  return (end: ConversionEnd) => {
    if (end.reason === 'passwordProtected') return t('file.passwordProtected')
    if (end.reason === 'tooBig') return t('file.tooBigToPreview')
    if (end.state === 'unavailable') return t('file.previewsOff')
    if (end.state === 'limit') return t('file.previewLimit')
    return t('file.cantPreview')
  }
}

/**
 * An office file while CampusPulse's converter makes its PDF (`mobile-d/04` §4.3): the shape
 * loader, "Preparing the slides", how many files are ahead, "Taking longer than usual" after 20 s,
 * and the ways to open it elsewhere meanwhile.
 */
export function OfficeWaiting({
  name,
  status,
  slow,
  top,
  onOpenWith,
  onSave,
  busy,
}: {
  name: string
  status: ConversionStatus | null
  slow: boolean
  top: number
  onOpenWith: () => void
  onSave: () => void
  busy: boolean
}) {
  const { t } = useTranslation()
  const ahead = status?.state === 'queued' ? (status.position ?? 0) : 0
  return (
    <View style={[styles.wrap, { paddingTop: top }]} accessibilityLiveRegion="polite">
      <LoadingIndicator />
      <Text style={[type.titleM, styles.ink, styles.center]}>
        {t(`file.preparing.${officeShape(name)}`)}
      </Text>
      {ahead > 0 ? (
        <Text style={[type.bodyM, styles.muted, styles.center]}>
          {t('file.queued', { count: ahead })}
        </Text>
      ) : null}
      {slow ? (
        <Text style={[type.bodyM, styles.muted, styles.center]}>{t('file.slow')}</Text>
      ) : null}
      <View style={styles.buttons}>
        <Button
          label={t('file.openWith')}
          icon="apps"
          variant="tonal"
          loading={busy}
          onPress={onOpenWith}
        />
        <Button
          label={t('file.saveToDownloads')}
          icon="download"
          variant="text"
          disabled={busy}
          onPress={onSave}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    paddingHorizontal: space.xl,
    backgroundColor: color.surface,
  },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  center: { textAlign: 'center' },
  buttons: { alignSelf: 'stretch', gap: space.sm, marginTop: space.lg },
})
