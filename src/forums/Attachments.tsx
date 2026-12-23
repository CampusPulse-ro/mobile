import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View } from 'react-native'

import type { StagedFile } from '@/activity/assign/staging'
import type { Source } from '@/activity/assign/sources'
import { AddSheet } from '@/activity/assign/Staged'
import { useAssignmentText } from '@/activity/text'
import { IconButton } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { FILE_TYPE_ICON, fileTypeOf } from '@/courses/model'
import { device } from '@/device'
import { color, radius, space, type } from '@/theme'

/** The files staged with a post, in one scrolling row: name, size, and taking one out. */
export function Attachments({
  files,
  maxBytes,
  onRemove,
  disabled = false,
}: {
  files: StagedFile[]
  maxBytes: number | null
  onRemove: (id: string) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  if (files.length === 0) return null
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.files}
    >
      {files.map((file) => {
        const over = maxBytes !== null && (file.size ?? 0) > maxBytes
        return (
          <View key={file.id} style={[styles.file, over && styles.over]}>
            <Icon
              name={FILE_TYPE_ICON[fileTypeOf(file.name, file.mimeType)]}
              size={20}
              color={color.onSurfaceVariant}
            />
            <View style={styles.name}>
              <Text style={[type.labelL, styles.ink]} numberOfLines={1}>
                {file.name}
              </Text>
              {file.size !== null ? (
                <Text style={[type.bodyS, over ? styles.error : styles.muted]}>
                  {text.size(file.size)}
                </Text>
              ) : null}
            </View>
            <IconButton
              icon="close"
              label={t('forum.removeFile', { name: file.name })}
              onPress={() => onRemove(file.id)}
              disabled={disabled}
            />
          </View>
        )
      })}
    </ScrollView>
  )
}

/** The attach button and the sheet of the phone's sources (the hand-in's). */
export function AttachButton({
  onPick,
  disabled = false,
}: {
  onPick: (source: Source) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <>
      <View style={styles.attach}>
        <IconButton
          icon="attachFile"
          label={t('forum.attach')}
          onPress={() => setOpen(true)}
          disabled={disabled}
        />
      </View>
      <AddSheet
        open={open}
        scanFirst={false}
        canScan={device !== null}
        onClose={() => setOpen(false)}
        onPick={(source) => {
          setOpen(false)
          onPick(source)
        }}
      />
    </>
  )
}

const styles = StyleSheet.create({
  files: { gap: space.sm, paddingHorizontal: space.xs },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: color.surfaceContainerHighest,
  },
  over: { borderColor: color.error },
  name: { maxWidth: 200, paddingVertical: space.xs },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
  attach: { height: 48, justifyContent: 'center' },
})
