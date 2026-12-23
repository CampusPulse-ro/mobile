import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { AnswerCard } from '@/activity/AnswerCard'
import { FileRow } from '@/activity/FileRow'
import { Loaded } from '@/activity/Loaded'
import { useAssignmentText } from '@/activity/text'
import { Button } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { List, SectionTitle } from '@/components/List'
import { openLink } from '@/components/openLink'
import { Text } from '@/components/Text'
import { useDayName } from '@/forms/fields'
import { HtmlContent } from '@/html/HtmlContent'
import { color, radius, space, type } from '@/theme'

import {
  useDatabase,
  useEntries,
  type Database,
  type Entry,
  type EntryValue,
  type Field,
} from './api'

/**
 * A database on its activity screen (the web's `DatabaseView`): Add entry when the student may,
 * else why not, then everyone's entries, each value by its field's kind.
 */
export function DatabaseView({
  cmid,
  enabled,
  now,
}: {
  cmid: number
  enabled: boolean
  now: number
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const query = useDatabase(cmid, { enabled })
  return (
    <Loaded query={query} enabled={enabled} label={t('database.loading')}>
      {(data) => (
        <>
          <AnswerCard
            cvUrl={data.cvUrl}
            lines={[
              data.reason && t(`database.reason.${data.reason}`),
              data.maxEntries !== null
                ? t('database.yours', { count: data.myEntries, max: data.maxEntries })
                : data.myEntries > 0 && t('database.yoursNoMax', { count: data.myEntries }),
              data.entriesBeforeViewing > 0 &&
                t('database.beforeViewing', { count: data.entriesBeforeViewing }),
              data.canAdd && data.needsApproval && t('database.needsApproval'),
            ]}
            action={
              data.canAdd
                ? {
                    label: t('database.add'),
                    icon: 'add',
                    onPress: () =>
                      router.push({ pathname: '/database/[cmid]/add', params: { cmid } }),
                  }
                : null
            }
          />
          <Entries database={data} enabled={enabled} now={now} />
        </>
      )}
    </Loaded>
  )
}

function Entries({
  database,
  enabled,
  now,
}: {
  database: Database
  enabled: boolean
  now: number
}) {
  const { t } = useTranslation()
  const query = useEntries(database.cmid, { enabled })
  return (
    <View style={styles.section}>
      <SectionTitle>{t('database.entries')}</SectionTitle>
      <Loaded query={query} enabled={enabled} label={t('database.loadingEntries')}>
        {(data) => {
          const entries = data.pages.flatMap((page) => page.entries)
          const total = data.pages.at(-1)?.total ?? 0
          if (entries.length === 0)
            return <Text style={[type.bodyM, styles.muted]}>{t('database.noEntries')}</Text>
          return (
            <>
              {entries.map((entry) => (
                <EntryCard key={entry.id} entry={entry} database={database} now={now} />
              ))}
              {query.hasNextPage ? (
                <View style={styles.more}>
                  <Text style={[type.bodyS, styles.muted]}>
                    {t('database.shown', { shown: entries.length, total })}
                  </Text>
                  <Button
                    label={t('database.more')}
                    variant="tonal"
                    loading={query.isFetchingNextPage}
                    onPress={() => void query.fetchNextPage()}
                  />
                </View>
              ) : null}
            </>
          )
        }}
      </Loaded>
    </View>
  )
}

function EntryCard({ entry, database, now }: { entry: Entry; database: Database; now: number }) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={[type.titleS, styles.ink]}>{entry.author}</Text>
        {entry.createdAt ? (
          <Text style={[type.bodyS, styles.muted]}>
            {text.when(Date.parse(entry.createdAt), now)}
          </Text>
        ) : null}
        {entry.mine || entry.awaitingApproval ? (
          <View style={styles.chips}>
            {entry.mine ? <Chip kind="small" label={t('database.mine')} /> : null}
            {entry.awaitingApproval ? (
              <Chip kind="small" icon="hourglassTop" label={t('database.awaitingApproval')} />
            ) : null}
          </View>
        ) : null}
      </View>
      {database.fields.map((field) => {
        const value = entry.values.find((v) => v.fieldId === field.id)
        return value ? (
          <View key={field.id} style={styles.value}>
            <Text style={[type.labelM, styles.muted]}>{field.name}</Text>
            <Value value={value} field={field} database={database} />
          </View>
        ) : null
      })}
    </View>
  )
}

function Value({
  value,
  field,
  database,
}: {
  value: EntryValue
  field: Field
  database: Database
}) {
  const dayName = useDayName()
  if (value.files?.length)
    return (
      <List>
        {value.files.map((file) => (
          <FileRow
            key={file.fileId}
            name={file.name}
            bytes={file.size}
            fileId={file.fileId}
            mimeType={file.mimeType}
            modifiedAt={file.modifiedAt}
            cvUrl={database.cvUrl}
            courseId={database.courseId}
          />
        ))}
      </List>
    )
  if (value.html) return <HtmlContent html={value.html} lines={4} courseId={database.courseId} />
  const shown = value.values?.length
    ? value.values.join(', ')
    : value.date
      ? dayName(value.date)
      : (value.text ?? '')
  if (field.kind === 'url' && /^https?:\/\//i.test(shown))
    return (
      <Text
        style={[type.bodyL, styles.link]}
        accessibilityRole="link"
        onPress={() => openLink(shown)}
      >
        {shown}
      </Text>
    )
  return <Text style={[type.bodyL, styles.ink]}>{shown}</Text>
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  head: { gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs },
  value: { gap: 2 },
  more: { alignItems: 'center', gap: space.sm },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  link: { color: color.primary, textDecorationLine: 'underline' },
})
