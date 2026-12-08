import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { useAssignmentText } from '@/activity/text'
import { List, ListItem, SectionTitle } from '@/components/List'
import { keptUsage, savedUsage, useFilesVersion } from '@/files/store'
import { space } from '@/theme'

/** What saved and kept files use now; `_version` runs a memoised call again when files change. */
function totals(_version: number) {
  return {
    saved: savedUsage().reduce((n, s) => n + s.bytes, 0),
    kept: keptUsage().bytes,
  }
}

/**
 * Profile → Files: what files saved for offline and kept automatically use, and the way to
 * **Storage on this phone**, where they are managed.
 */
export function FilesSection() {
  const { t } = useTranslation()
  const router = useRouter()
  const text = useAssignmentText()
  const { saved, kept } = totals(useFilesVersion())
  return (
    <View style={styles.section}>
      <SectionTitle>{t('storage.filesTitle')}</SectionTitle>
      <List>
        <ListItem
          icon="hardDrive"
          headline={t('storage.titlePhone')}
          supporting={t('storage.summary', { saved: text.size(saved), kept: text.size(kept) })}
          chevron
          onPress={() => router.push('/profile/storage')}
        />
      </List>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
})
