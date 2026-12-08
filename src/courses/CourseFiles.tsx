import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { useAssignmentText } from '@/activity/text'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { Text } from '@/components/Text'
import { WavyProgress } from '@/components/WavyProgress'
import { dismissSaving, stopSaving, useSaveJob } from '@/files/saveJobs'
import type { FileRef } from '@/files/store'
import { color, radius, space, type } from '@/theme'

import type { Contents } from './api'
import { leavesOf } from './model'

/** A course's files: every file of an item the student can open, each once (empty ones skipped). */
export function filesOf(contents: Contents | undefined): FileRef[] {
  if (!contents) return []
  const seen = new Map<string, FileRef>()
  for (const section of contents.sections)
    for (const item of leavesOf(section.items)) {
      if (!item.available) continue
      for (const file of item.files)
        if (file.size !== 0 && !seen.has(file.fileId)) seen.set(file.fileId, file)
    }
  return [...seen.values()]
}

/** "Save 35 files, 396 KB, on this phone?": asked before a course's files are saved. */
export function SaveCourseDialog({
  open,
  count,
  size,
  onSave,
  onClose,
}: {
  open: boolean
  count: number
  size: number
  onSave: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      icon="cloudDownload"
      title={t('storage.saveCourseTitle', { count, size: text.size(size) })}
      actions={
        <>
          <Button label={t('storage.cancel')} variant="text" onPress={onClose} />
          <Button label={t('storage.saveCourse')} variant="text" onPress={onSave} />
        </>
      }
    >
      <Text style={[type.bodyM, styles.muted]}>{t('storage.saveCourseBody')}</Text>
    </Dialog>
  )
}

/** "Remove 35 saved files of DSA from this phone?" */
export function RemoveSavedDialog({
  open,
  count,
  name,
  onRemove,
  onClose,
}: {
  open: boolean
  count: number
  name: string
  onRemove: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      icon="delete"
      title={t('storage.removeCourseTitle', { count, name })}
      actions={
        <>
          <Button label={t('storage.keep')} variant="text" onPress={onClose} />
          <Button label={t('storage.remove')} variant="textDanger" onPress={onRemove} />
        </>
      }
    >
      <Text style={[type.bodyM, styles.muted]}>{t('storage.removeBody')}</Text>
    </Dialog>
  )
}

/**
 * How far saving a course's files has got, with Stop (the M3 wavy indicator, something on); then
 * what was saved, dismissible.
 */
export function SaveProgress({ courseId }: { courseId: number }) {
  const { t } = useTranslation()
  const job = useSaveJob(courseId)
  if (!job) return null
  if (job.running)
    return (
      <View style={styles.running} accessibilityLiveRegion="polite">
        <View style={styles.row}>
          <Text style={[type.bodyM, styles.ink, styles.flex]}>
            {t('storage.saving', { done: job.done, total: job.total })}
          </Text>
          <Button
            label={t('storage.stop')}
            icon="stopCircle"
            variant="text"
            size="sm"
            onPress={() => stopSaving(courseId)}
          />
        </View>
        <WavyProgress
          value={job.total ? job.done / job.total : 0}
          label={t('storage.savingLabel')}
          valueText={t('storage.saving', { done: job.done, total: job.total })}
          tint={color.primary}
          track={color.surfaceContainerHighest}
        />
      </View>
    )
  const saved = job.done - job.failed
  return (
    <Banner
      tone={job.failed ? 'info' : 'success'}
      icon="cloudDone"
      onDismiss={() => dismissSaving(courseId)}
      dismissLabel={t('storage.dismiss')}
    >
      {job.stopped
        ? t('storage.stopped', { done: saved, total: job.total })
        : job.failed
          ? t('storage.savedSome', { done: saved, failed: job.failed })
          : t('storage.savedAll', { count: saved })}
    </Banner>
  )
}

const styles = StyleSheet.create({
  running: {
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceContainer,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
