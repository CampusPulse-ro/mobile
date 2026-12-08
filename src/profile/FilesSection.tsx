import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { useAssignmentText } from '@/activity/text'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { List, ListItem, SectionTitle } from '@/components/List'
import { useSnackbar } from '@/components/Snackbar'
import { SwitchRow } from '@/components/Switch'
import { Text } from '@/components/Text'
import { clearKept, keepFilesOn, keptUsage, setKeepFiles } from '@/files/store'
import { color, space, type } from '@/theme'

/**
 * Profile → Files on this phone (the web's storage section, the automatic half): **Keep files I
 * open**, what the kept files use, and Remove (asked first). Files saved for offline and the full
 * Storage screen come with them.
 */
export function FilesSection() {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const snackbar = useSnackbar()
  const [keep, setKeep] = useState(keepFilesOn)
  const [usage, setUsage] = useState(keptUsage)
  const [asking, setAsking] = useState(false)
  // Files opened since Profile was last shown count too.
  useFocusEffect(useCallback(() => setUsage(keptUsage()), []))

  const remove = () => {
    setAsking(false)
    clearKept()
    setUsage(keptUsage())
    snackbar(t('storage.removed'))
  }

  return (
    <View style={styles.section}>
      <SectionTitle>{t('storage.titlePhone')}</SectionTitle>
      <List>
        <SwitchRow
          label={t('storage.keepOpened')}
          supporting={t('storage.keepOpenedNote')}
          checked={keep}
          onChange={(on) => {
            setKeepFiles(on)
            setKeep(on)
            setUsage(keptUsage())
          }}
        />
        <ListItem
          icon="draft"
          headline={t('storage.kept')}
          supporting={t('storage.keptSize', {
            count: usage.count,
            size: text.size(usage.bytes),
          })}
          accessibilityRole="none"
          trailing={
            usage.count > 0 ? (
              <Button
                label={t('storage.remove')}
                variant="text"
                size="sm"
                onPress={() => setAsking(true)}
              />
            ) : undefined
          }
        />
      </List>
      <Text style={[type.bodyS, styles.muted, styles.note]}>{t('storage.signOutNotePhone')}</Text>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title={t('storage.removeKeptTitle')}
        icon="delete"
        actions={
          <>
            <Button label={t('storage.cancel')} variant="text" onPress={() => setAsking(false)} />
            <Button label={t('storage.remove')} variant="textDanger" onPress={remove} />
          </>
        }
      >
        <Text style={[type.bodyM, styles.muted]}>{t('storage.removeBody')}</Text>
      </Dialog>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  muted: { color: color.onSurfaceVariant },
  note: { paddingHorizontal: 4 },
})
