import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import type { CvAssignmentDetail } from '@/campusVirtual/api'
import { Chip } from '@/components/Chip'
import { List, SectionTitle } from '@/components/List'
import { Text } from '@/components/Text'
import { color, radius, space, type } from '@/theme'

import { FileRow } from '../FileRow'
import { ms, useAssignmentText } from '../text'

/**
 * The submission as Campus Virtual has it (the web's SubmissionCard, read side): its status, when
 * it last changed, the online text and the files, each file opening in the browser. On a group
 * assignment all of that is the group's, and it says who is still waited for.
 */
export function Submission({ detail, now }: { detail: CvAssignmentDetail; now: number }) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const { assignment: rules, submission, gradeState } = detail
  const group = submission.group
  const started = submission.status !== 'none' && submission.status !== 'new'
  const modifiedAt = ms(submission.modifiedAt)
  const showText = rules.onlineText !== null || submission.text !== ''
  const showFiles = rules.files !== null || submission.files.length > 0
  return (
    <View style={styles.section}>
      <SectionTitle>
        {group
          ? group.name
            ? t('assign.group.titleOf', { group: group.name })
            : t('assign.group.title')
          : t('assignments.detail.submission')}
      </SectionTitle>
      <View style={styles.card}>
        <View style={styles.chips}>
          <Chip kind="small" label={text.status(submission)} />
          {gradeState === 'inMarking' ? (
            // Moodle's `graded` is already set while the teacher is still marking.
            <Chip kind="small" icon="rateReview" label={t('assignments.status.inMarking')} />
          ) : submission.graded ? (
            <Chip kind="small" icon="grade" label={t('assignments.status.graded')} />
          ) : null}
        </View>
        {group?.isDefault ? (
          <Text style={[type.bodyM, styles.ink]}>{t('assign.group.shared')}</Text>
        ) : null}
        {group?.submittedByYou && (group.waitingFor > 0 || submission.status !== 'submitted') ? (
          <Text style={[type.bodyM, styles.ink]}>{t('assign.group.byYou')}</Text>
        ) : null}
        {group && group.waitingFor > 0 ? (
          <Text style={[type.bodyM, styles.ink]}>
            {group.submittedByYou
              ? t('assign.group.waiting', { count: group.waitingFor })
              : group.waitingFor === 1
                ? t('assign.group.waitingYou')
                : t('assign.group.waitingYouAnd', { count: group.waitingFor - 1 })}
          </Text>
        ) : null}
        {started && modifiedAt !== null ? (
          <Text style={[type.bodyM, styles.muted]}>
            {t('assignments.detail.lastModified', { when: text.when(modifiedAt, now) })}
          </Text>
        ) : null}
        {showText ? (
          <View style={styles.block}>
            <Text style={[type.labelL, styles.muted]}>{t('assignments.detail.onlineText')}</Text>
            {submission.text ? (
              <Text selectable style={[type.bodyL, styles.ink]}>
                {submission.text}
              </Text>
            ) : (
              <Text style={[type.bodyM, styles.muted]}>{t('assignments.detail.noText')}</Text>
            )}
          </View>
        ) : null}
      </View>
      {showFiles ? (
        submission.files.length === 0 ? (
          <Text style={[type.bodyM, styles.muted, styles.noFiles]}>
            {t('assignments.detail.noFiles')}
          </Text>
        ) : (
          <List>
            {submission.files.map((file, index) => (
              <FileRow
                key={file.fileId ?? `${file.name}-${index}`}
                name={file.name}
                bytes={file.bytes}
                fileId={file.fileId}
                mimeType={file.mimeType}
              />
            ))}
          </List>
        )
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  block: { gap: space.xs },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  noFiles: { paddingHorizontal: space.lg },
})
