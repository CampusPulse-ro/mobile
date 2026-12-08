import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View } from 'react-native'

import { extensionOf } from '@/activity/checks'
import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { FILE_TYPE_ICON, fileTypeOf } from '@/courses/model'
import { color, radius, space, type } from '@/theme'

import type { FileRef } from '../store'

/**
 * A file the app doesn't show (`mobile-d/04` §4.2, "anything else"), or couldn't: its icon, name
 * and what it is, why, and the ways to open it elsewhere.
 */
export function FileCard({
  file,
  meta,
  message,
  top,
  actions,
}: {
  file: FileRef
  meta: string
  /** Why it isn't shown here; by default, that the app can't show this type. */
  message?: string
  top: number
  actions: { busy: boolean; openWith: () => void; saveToDownloads: () => void; share: () => void }
}) {
  const { t } = useTranslation()
  const ext = extensionOf(file.name).slice(1)
  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: top + space.xxl }]}>
      <View style={styles.art}>
        <Icon
          name={FILE_TYPE_ICON[fileTypeOf(file.name, file.mimeType)]}
          size={48}
          color={color.onSecondaryContainer}
        />
      </View>
      <View style={styles.text}>
        <Text style={[type.titleL, styles.ink, styles.center]} selectable>
          {file.name}
        </Text>
        <Text style={[type.bodyM, styles.muted, styles.center]}>{meta}</Text>
      </View>
      <Text style={[type.bodyL, styles.muted, styles.center]}>
        {message ?? (ext ? t('file.cantShow', { ext }) : t('file.cantShowAny'))}
      </Text>
      <View style={styles.buttons}>
        <Button
          label={t('file.openWith')}
          icon="apps"
          loading={actions.busy}
          onPress={actions.openWith}
        />
        <Button
          label={t('file.saveToDownloads')}
          icon="download"
          variant="tonal"
          disabled={actions.busy}
          onPress={actions.saveToDownloads}
        />
        <Button
          label={t('file.share')}
          icon="share"
          variant="outlined"
          disabled={actions.busy}
          onPress={actions.share}
        />
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: {
    alignItems: 'center',
    gap: space.xl,
    paddingHorizontal: space.xl,
    paddingBottom: space.xxl,
  },
  art: {
    width: 112,
    height: 112,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.secondaryContainer,
  },
  text: { gap: space.xs, alignSelf: 'stretch' },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  center: { textAlign: 'center' },
  buttons: { alignSelf: 'stretch', gap: space.sm },
})
