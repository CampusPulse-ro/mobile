import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard, StyleSheet, View, type TextInput } from 'react-native'

import { ApiError, problemType } from '@/api/client'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { Dialog } from '@/components/Dialog'
import { Sheet, SheetScrollView } from '@/components/Sheet'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { haptic } from '@/design/haptics'
import { color, space, type } from '@/theme'
import {
  addDays,
  campusClock,
  campusInstant,
  campusToday,
  useMyTimetable,
  useSettings,
} from '@/timetable'

import { DueField } from './DueField'
import {
  DEADLINE_LIMITS,
  useDeleteDeadline,
  useManualDeadlines,
  useSaveDeadline,
  type ManualDeadline,
} from './manual'

/** What the sheet is doing: adding one, changing one (by id), or closed. */
export type Editing = { mode: 'add' } | { mode: 'edit'; id: string } | null

type Form = { title: string; course: string; date: string; time: string; notes: string }

/** A new deadline is due tomorrow at 23:59 until the student picks a time. */
function blank(): Form {
  return { title: '', course: '', date: addDays(campusToday(), 1), time: '23:59', notes: '' }
}

function formOf(deadline: ManualDeadline): Form {
  const due = new Date(deadline.dueAt)
  return {
    title: deadline.title,
    course: deadline.course ?? '',
    date: campusToday(due),
    time: campusClock(due),
    notes: deadline.notes ?? '',
  }
}

/**
 * What was typed into an add that was closed without saving: the next add starts from it (the
 * web's note 4: closing the sheet, or Back, must not lose it). Kept while the app runs.
 */
let addDraft: Form | null = null

/**
 * Adding or changing one of the student's own deadlines (the web's `DeadlineSheet`), in D's
 * bottom sheet: a title (focused, with the keyboard, when adding), a course (typed, or one of the
 * timetable's subjects), when it's due (the native date and time pickers, campus time) and notes.
 * A deadline being changed can be deleted here, after a dialog.
 */
export function DeadlineSheet({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const { t } = useTranslation()
  const snackbar = useSnackbar()
  const manual = useManualDeadlines()
  const save = useSaveDeadline()
  const remove = useDeleteDeadline()
  const subjects = useSubjects()
  const deadline =
    editing?.mode === 'edit' ? (manual.data?.find((d) => d.id === editing.id) ?? null) : null
  const [form, setForm] = useState<Form>(blank)
  const [missingTitle, setMissingTitle] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  // A new add or edit starts from its own values (state reset while rendering, React's pattern).
  const [shownFor, setShownFor] = useState<string | null>(null)
  const key = editing ? (editing.mode === 'add' ? 'add' : `edit:${editing.id}`) : null
  if (key !== null && key !== shownFor && (editing?.mode === 'add' || deadline)) {
    setShownFor(key)
    setForm(editing?.mode === 'add' ? (addDraft ?? blank()) : formOf(deadline!))
    setMissingTitle(false)
    setProblem(null)
  }
  // …and without the last one's failure.
  const { reset } = save
  useEffect(() => reset(), [shownFor, reset])
  // Adding starts typing: the title gets focus, and the keyboard, once the sheet is in its window
  // (`autoFocus` there focuses the field but leaves the keyboard down).
  const titleField = useRef<TextInput>(null)
  useEffect(() => {
    if (shownFor !== 'add') return
    const timer = setTimeout(() => titleField.current?.focus(), 300)
    return () => clearTimeout(timer)
  }, [shownFor])
  // While it closes, the sheet keeps showing what it showed.
  const mode = shownFor?.startsWith('edit:') ? 'edit' : 'add'
  const set = (field: keyof Form) => (value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    if (field === 'title' && value.trim() !== '') setMissingTitle(false)
  }

  const close = () => {
    if (save.isPending) return
    if (mode === 'add') {
      const empty =
        form.title.trim() === '' && form.course.trim() === '' && form.notes.trim() === ''
      addDraft = empty ? null : form
    }
    Keyboard.dismiss()
    setShownFor(null)
    onClose()
  }

  const failure = (error: unknown) => {
    const kind = problemType(error)
    return kind === 'deadline-limit'
      ? t('deadlines.form.limit')
      : kind === 'invalid-deadline'
        ? t('deadlines.form.invalid')
        : error instanceof ApiError && error.status === 404
          ? t('deadlines.own.gone')
          : error instanceof ApiError
            ? t('api.serverError')
            : t('deadlines.own.unreachable')
  }

  const submit = () => {
    if (save.isPending) return
    if (form.title.trim() === '') {
      setMissingTitle(true)
      return
    }
    setProblem(null)
    save.mutate(
      {
        id: mode === 'edit' ? deadline?.id : undefined,
        input: {
          title: form.title,
          course: form.course,
          notes: form.notes,
          dueAt: campusInstant(form.date, form.time).toISOString(),
        },
      },
      {
        onSuccess: () => {
          haptic('success')
          if (mode === 'add') addDraft = null
          snackbar(mode === 'edit' ? t('deadlines.saved') : t('deadlines.added'))
          Keyboard.dismiss()
          setShownFor(null)
          onClose()
        },
        onError: (error) => setProblem(failure(error)),
      },
    )
  }

  const confirmDelete = () => {
    if (!deadline) return
    remove.mutate(deadline.id, {
      onSuccess: () => {
        setDeleting(false)
        haptic('success')
        snackbar(t('deadlines.deleted'))
        setShownFor(null)
        onClose()
      },
      onError: (error) => {
        setDeleting(false)
        setProblem(failure(error))
      },
    })
  }

  const busy = save.isPending || remove.isPending
  return (
    <>
      <Sheet
        open={editing !== null && (editing.mode === 'add' || deadline !== null)}
        onClose={close}
        closeLabel={t('common.close')}
        tall
      >
        <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={[type.headlineS, styles.ink]}>
            {mode === 'edit' ? t('deadlines.form.editTitle') : t('deadlines.form.addTitle')}
          </Text>
          <TextField
            ref={titleField}
            label={t('deadlines.form.title')}
            value={form.title}
            onChangeText={set('title')}
            maxLength={DEADLINE_LIMITS.title}
            placeholder={t('deadlines.form.titlePlaceholder')}
            returnKeyType="next"
            submitBehavior="blurAndSubmit"
            error={missingTitle ? t('deadlines.form.titleRequired') : null}
            raised
          />
          <View style={styles.field}>
            <TextField
              label={t('deadlines.form.course')}
              hint={t('deadlines.form.optional')}
              value={form.course}
              onChangeText={set('course')}
              maxLength={DEADLINE_LIMITS.course}
              returnKeyType="done"
              submitBehavior="blurAndSubmit"
              raised
            />
            {subjects.length > 0 ? (
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel={t('deadlines.form.pickCourse')}
                style={styles.chips}
              >
                {subjects.map((subject) => (
                  <Chip
                    key={subject}
                    kind="filter"
                    label={subject}
                    selected={form.course.trim() === subject}
                    onPress={() => {
                      Keyboard.dismiss()
                      set('course')(form.course.trim() === subject ? '' : subject)
                    }}
                  />
                ))}
              </View>
            ) : null}
          </View>
          <DueField
            date={form.date}
            time={form.time}
            onChange={(date, time) => setForm((current) => ({ ...current, date, time }))}
          />
          <TextField
            label={t('deadlines.form.notes')}
            hint={t('deadlines.form.optional')}
            value={form.notes}
            onChangeText={set('notes')}
            maxLength={DEADLINE_LIMITS.notes}
            multiline
            raised
          />
          <Text style={[type.bodyS, styles.muted]}>
            {t('deadlines.form.noNotification')} {t('deadlines.form.private')}
          </Text>
          {problem ? (
            <Banner tone="error" alert>
              {problem}
            </Banner>
          ) : null}
          <View style={styles.actions}>
            {mode === 'edit' ? (
              <Button
                label={t('deadlines.delete.confirm')}
                variant="textDanger"
                icon="delete"
                disabled={busy}
                onPress={() => setDeleting(true)}
              />
            ) : null}
            <View style={styles.flex} />
            <Button
              label={t('deadlines.form.cancel')}
              variant="text"
              disabled={busy}
              onPress={close}
            />
            <Button
              label={mode === 'edit' ? t('deadlines.form.save') : t('deadlines.form.add')}
              loading={save.isPending}
              onPress={submit}
            />
          </View>
        </SheetScrollView>
      </Sheet>
      <Dialog
        open={deleting}
        onClose={() => {
          if (!remove.isPending) setDeleting(false)
        }}
        busy={remove.isPending}
        icon="delete"
        title={t('deadlines.delete.title')}
        actions={
          <>
            <Button
              label={t('deadlines.form.cancel')}
              variant="text"
              disabled={remove.isPending}
              onPress={() => setDeleting(false)}
            />
            <Button
              label={t('deadlines.delete.confirm')}
              variant="textDanger"
              loading={remove.isPending}
              onPress={confirmDelete}
            />
          </>
        }
      >
        <Text style={[type.bodyM, styles.muted]}>
          {t('deadlines.delete.body', { title: deadline?.title ?? form.title })}
        </Text>
      </Dialog>
    </>
  )
}

/** The subjects in the student's timetable for the next four weeks, to pick a course from. */
function useSubjects(): string[] {
  const today = campusToday()
  const settings = useSettings()
  const timetable = useMyTimetable(today, addDays(today, 27), {
    enabled: Boolean(settings.data?.studyGroup),
  })
  const names = new Set(
    (timetable.data?.occurrences ?? []).map(
      (occurrence) => occurrence.shortName || occurrence.subject,
    ),
  )
  return [...names].sort((a, b) => a.localeCompare(b, 'ro'))
}

const styles = StyleSheet.create({
  content: { gap: space.lg, paddingHorizontal: space.xl, paddingBottom: space.xl },
  field: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
