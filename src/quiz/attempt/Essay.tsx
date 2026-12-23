import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { pickFrom, type Source } from '@/activity/assign/sources'
import { AddSheet } from '@/activity/assign/Staged'
import { addFiles, clearStage } from '@/activity/assign/staging'
import { FileRow } from '@/activity/FileRow'
import { htmlToText } from '@/activity/html'
import { useAssignmentText } from '@/activity/text'
import type { PickedFile } from '@/campusVirtual/api'
import { Button, IconButton } from '@/components/Button'
import { List } from '@/components/List'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { deviceAvailable } from '@/device'
import { HtmlContent } from '@/html/HtmlContent'
import { isPlainHtml, textToHtml } from '@/html/plain'
import { color, radius, space, type } from '@/theme'

import type { Input } from './api'
import { wordCount } from './draft'

/**
 * An essay: its text as the teacher set it (monospaced for code) with the words counted against
 * the limits, and its files, which are saved as soon as they're added or taken out. A text written
 * with formatting on the website is shown as it is; editing it here makes it plain, and asks first.
 */
export function Essay({
  name,
  input,
  text,
  disabled,
  uploading,
  courseId,
  onText,
  onAttach,
}: {
  /** The question's own name on this phone, for the files on their way. */
  name: string
  input: NonNullable<Input['essay']>
  text: string
  disabled: boolean
  uploading: boolean
  courseId: number
  onText: (text: string) => void
  onAttach: (keep: string[], files: PickedFile[]) => Promise<void>
}) {
  const { t } = useTranslation()
  const words = useAssignmentText()
  const editor = input.format === 'editor'
  const [plain, setPlain] = useState(
    () => !editor || (isPlainHtml(text) && !input.textHasEmbeddedFiles),
  )
  // The field's own text: Moodle's paragraphs don't come back exactly as the lines typed.
  const [typed, setTyped] = useState(() => (editor ? htmlToText(text) : text))
  const [adding, setAdding] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  // Changed elsewhere, or read again: the field follows, but not while it says the same.
  const outside = editor ? htmlToText(text) : text
  if (outside.trim() !== typed.trim() && plain && (editor ? textToHtml(typed) : typed) !== text)
    setTyped(outside)

  const count = wordCount(plain ? typed : outside)
  const limits = [
    input.minWords ? t('quiz.essay.min', { count: input.minWords }) : null,
    input.maxWords ? t('quiz.essay.max', { count: input.maxWords }) : null,
  ]
    .filter(Boolean)
    .join(', ')
  const over = input.maxWords !== null && count > input.maxWords
  const rules = input.attachments
  const kept = input.files.map((file) => file.fileId)

  const add = async (source: Source) => {
    setAdding(false)
    setNote(null)
    const result = await pickFrom(
      source,
      { scan: t('assign.source.scanName'), photo: t('assign.source.photoName') },
      name,
    )
    if (result.kind === 'unavailable') setNote(t('assignments.edit.pickerUnavailable'))
    else if (result.kind === 'denied') setNote(t('assign.source.cameraDenied'))
    else if (result.kind === 'failed') setNote(t('assignments.edit.pickerFailed'))
    else if (result.kind === 'picked') {
      // Copied into the app first: a picker's own file can be gone before it is sent.
      const files = addFiles(name, result.files).map((file) => ({ ...file, size: file.size ?? 0 }))
      const big = files.find((file) => rules && rules.maxBytes > 0 && file.size > rules.maxBytes)
      if (rules && rules.max > 0 && kept.length + files.length > rules.max)
        setNote(t('assignments.problem.tooMany', { max: rules.max }))
      else if (big && rules)
        setNote(
          `${big.name}: ${t('assignments.problem.tooBig', { size: words.size(rules.maxBytes) })}`,
        )
      else await onAttach(kept, files)
      clearStage(name)
    }
  }

  return (
    <View style={styles.view}>
      {input.format === 'none' ? null : plain ? (
        <TextField
          label={t('quiz.essay.label')}
          labelHidden
          raised
          multiline
          editable={!disabled}
          value={typed}
          autoCorrect={input.format !== 'monospaced'}
          autoCapitalize={input.format === 'monospaced' ? 'none' : 'sentences'}
          monospaced={input.format === 'monospaced'}
          onChangeText={(next) => {
            setTyped(next)
            onText(editor ? textToHtml(next) : next)
          }}
        />
      ) : (
        <View style={styles.formatted}>
          <HtmlContent html={text} lines={null} courseId={courseId} />
          {disabled ? null : input.textHasEmbeddedFiles ? (
            // Its pictures would be lost: Campus Virtual's own editor keeps them.
            <Text style={[type.bodyS, styles.muted]}>{t('quiz.essay.pictures')}</Text>
          ) : (
            <>
              <Text style={[type.bodyS, styles.muted]}>{t('quiz.essay.formatted')}</Text>
              <Button
                label={t('quiz.essay.makePlain')}
                variant="text"
                size="sm"
                onPress={() => setPlain(true)}
              />
            </>
          )}
        </View>
      )}
      {input.format === 'none' ? null : (
        <Text style={[type.bodyS, over ? styles.error : styles.muted]}>
          {limits
            ? t('quiz.essay.countWithLimits', { count, limits })
            : t('quiz.essay.count', { count })}
        </Text>
      )}
      {rules ? (
        <View style={styles.files}>
          <Text style={[type.labelL, styles.ink]}>{t('quiz.essay.files')}</Text>
          <Text style={[type.bodyS, styles.muted]}>
            {[
              rules.max > 0 ? t('quiz.essay.filesMax', { count: rules.max }) : null,
              rules.maxBytes > 0
                ? t('quiz.essay.filesSize', { size: words.size(rules.maxBytes) })
                : null,
              rules.types.join(', '),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {input.files.length > 0 ? (
            <List>
              {input.files.map((file) => (
                <FileRow
                  key={file.fileId}
                  name={file.name}
                  bytes={file.size}
                  fileId={file.fileId}
                  mimeType={file.mimeType}
                  courseId={courseId}
                  trailing={
                    disabled ? undefined : (
                      <IconButton
                        icon="close"
                        label={t('quiz.essay.remove', { name: file.name })}
                        disabled={uploading}
                        onPress={() =>
                          void onAttach(
                            kept.filter((id) => id !== file.fileId),
                            [],
                          )
                        }
                      />
                    )
                  }
                />
              ))}
            </List>
          ) : null}
          {note ? <Text style={[type.bodyM, styles.error]}>{note}</Text> : null}
          {!disabled && (rules.max <= 0 || kept.length < rules.max) ? (
            <View style={styles.start}>
              <Button
                label={t('quiz.essay.add')}
                icon="add"
                variant="tonal"
                loading={uploading}
                onPress={() => setAdding(true)}
              />
            </View>
          ) : null}
          <AddSheet
            open={adding}
            scanFirst={rules.types.includes('.pdf')}
            canScan={deviceAvailable && (rules.types.length === 0 || rules.types.includes('.pdf'))}
            onClose={() => setAdding(false)}
            onPick={(source) => void add(source)}
          />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  view: { gap: space.sm },
  formatted: {
    alignItems: 'flex-start',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceContainerHigh,
  },
  files: { gap: space.sm, paddingTop: space.sm },
  start: { alignItems: 'flex-start' },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
})
