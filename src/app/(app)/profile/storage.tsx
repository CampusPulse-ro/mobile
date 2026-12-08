import { Paths } from 'expo-file-system'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAssignmentText } from '@/activity/text'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { List, ListItem, SectionTitle } from '@/components/List'
import { useSnackbar } from '@/components/Snackbar'
import { SwitchRow } from '@/components/Switch'
import { Text } from '@/components/Text'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { useConnected, useCourseList } from '@/courses/api'
import {
  clearKept,
  keepFilesOn,
  keptUsage,
  mobileDataUpdatesOn,
  removeAllSaved,
  removeSavedOf,
  savedUsage,
  setKeepFiles,
  setMobileDataUpdates,
  useFilesVersion,
} from '@/files/store'
import { color, radius, space, type } from '@/theme'

type Removing =
  | { kind: 'course'; courseId: number | null; name: string; count: number }
  | { kind: 'kept' }
  | { kind: 'all'; bytes: number }

/** The phone's free space, when Android says. */
function freeSpace(): number | null {
  try {
    return Paths.availableDiskSpace
  } catch {
    return null
  }
}

/**
 * Profile → Storage on this phone (`mobile-d/04` §4.5, the web's `StorageSection`): what saved and
 * kept files use against the phone's free space, saved files per course with Remove, the kept
 * files with Remove, **Keep files I open**, **Update saved files on mobile data**, and **Remove all
 * saved files**. Every removal asks first; nothing changes on Campus Virtual.
 */
export default function StorageScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const bar = useAppBarScroll()
  const text = useAssignmentText()
  const snackbar = useSnackbar()
  const version = useFilesVersion()
  const { connected } = useConnected()
  const list = useCourseList({ enabled: connected })
  const [keep, setKeep] = useState(keepFilesOn)
  const [mobileData, setMobileData] = useState(mobileDataUpdatesOn)
  const [removing, setRemoving] = useState<Removing | null>(null)

  // Read again whenever files change (`version`): a course saving in the background, a removal.
  const { kept, saved, free } = readUsage(version)
  const savedBytes = saved.reduce((n, s) => n + s.bytes, 0)
  const used = savedBytes + kept.bytes
  const courseName = (id: number | null) =>
    (id !== null &&
      list.data?.groups.flatMap((g) => g.courses).find((c) => c.id === id)?.fullName) ||
    t('storage.otherFiles')

  const confirm = () => {
    if (!removing) return
    if (removing.kind === 'course') removeSavedOf(removing.courseId)
    else if (removing.kind === 'kept') clearKept()
    else removeAllSaved()
    setRemoving(null)
    snackbar(t('storage.removed'))
  }

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        onScroll={bar.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + BAR + space.sm, paddingBottom: insets.bottom + space.xxl },
        ]}
      >
        <View style={styles.usage}>
          <Text style={[type.bodyL, styles.ink]}>
            {free !== null
              ? t('storage.usedPhone', { used: text.size(used), free: text.size(free) })
              : t('storage.usedNoQuota', { used: text.size(used) })}
          </Text>
          {free !== null ? (
            <View
              style={styles.track}
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={t('storage.titlePhone')}
              accessibilityValue={{
                min: 0,
                max: 100,
                now: Math.round((used / (used + free)) * 100),
              }}
            >
              <View
                style={[styles.fill, { width: `${Math.min(100, (used / (used + free)) * 100)}%` }]}
              />
            </View>
          ) : null}
        </View>

        <SectionTitle>{t('storage.savedTitle')}</SectionTitle>
        {saved.length === 0 ? (
          <Text style={[type.bodyM, styles.muted, styles.note]}>{t('storage.noneSaved')}</Text>
        ) : (
          <List>
            {saved.map((entry) => {
              const name = courseName(entry.courseId)
              return (
                <ListItem
                  key={entry.courseId ?? 'other'}
                  icon="cloudDone"
                  headline={name}
                  supporting={t('storage.saved', {
                    count: entry.count,
                    size: text.size(entry.bytes),
                  })}
                  accessibilityRole="none"
                  trailing={
                    <Button
                      label={t('storage.remove')}
                      variant="text"
                      size="sm"
                      accessibilityHint={t('storage.removeCourseLabel', { name })}
                      onPress={() =>
                        setRemoving({
                          kind: 'course',
                          courseId: entry.courseId,
                          name,
                          count: entry.count,
                        })
                      }
                    />
                  }
                />
              )
            })}
          </List>
        )}

        <SectionTitle>{t('storage.keptTitle')}</SectionTitle>
        <List>
          <ListItem
            icon="history"
            headline={t('storage.keptRecent')}
            supporting={t('storage.keptSize', { count: kept.count, size: text.size(kept.bytes) })}
            accessibilityRole="none"
            trailing={
              kept.count > 0 ? (
                <Button
                  label={t('storage.remove')}
                  variant="text"
                  size="sm"
                  accessibilityHint={t('storage.removeKeptLabel')}
                  onPress={() => setRemoving({ kind: 'kept' })}
                />
              ) : undefined
            }
          />
          <SwitchRow
            label={t('storage.keepOpened')}
            supporting={t('storage.keepOpenedNote')}
            checked={keep}
            onChange={(on) => {
              setKeepFiles(on)
              setKeep(on)
            }}
          />
          <SwitchRow
            label={t('storage.mobileData')}
            supporting={t('storage.mobileDataNote')}
            checked={mobileData}
            onChange={(on) => {
              setMobileDataUpdates(on)
              setMobileData(on)
            }}
          />
        </List>

        {saved.length > 0 ? (
          <List>
            <ListItem
              icon="delete"
              danger
              headline={t('storage.removeAll')}
              onPress={() => setRemoving({ kind: 'all', bytes: savedBytes })}
            />
          </List>
        ) : null}
        <Text style={[type.bodyS, styles.muted, styles.note]}>{t('storage.signOutNotePhone')}</Text>
      </Animated.ScrollView>
      <TopAppBar
        title={t('storage.titlePhone')}
        scrollY={bar.scrollY}
        onBack={() => router.back()}
        backLabel={t('nav.back')}
      />
      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={
          removing?.kind === 'course'
            ? t('storage.removeCourseTitle', { count: removing.count, name: removing.name })
            : removing?.kind === 'kept'
              ? t('storage.removeKeptTitle')
              : t('storage.removeAllTitle', {
                  size: text.size(removing?.kind === 'all' ? removing.bytes : 0),
                })
        }
        icon="delete"
        actions={
          <>
            <Button label={t('storage.keep')} variant="text" onPress={() => setRemoving(null)} />
            <Button label={t('storage.remove')} variant="textDanger" onPress={confirm} />
          </>
        }
      >
        <Text style={[type.bodyM, styles.muted]}>{t('storage.removeBody')}</Text>
      </Dialog>
    </View>
  )
}

/** What files use now; `_version` makes a memoised call run again when files change. */
function readUsage(_version: number) {
  return { kept: keptUsage(), saved: savedUsage(), free: freeSpace() }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { gap: space.sm, paddingHorizontal: space.lg },
  usage: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainerLow,
  },
  track: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: color.surfaceContainerHighest,
  },
  fill: { height: 8, borderRadius: 4, backgroundColor: color.primary },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  note: { paddingHorizontal: 4 },
})
