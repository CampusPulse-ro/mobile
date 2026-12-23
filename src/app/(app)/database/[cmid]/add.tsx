import { useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { moodleText } from '@/activity/html'
import { ApiError, mayHaveHappened } from '@/api/client'
import { useOnline } from '@/api/online'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { useConnected } from '@/courses/api'
import {
  added,
  addEntry,
  readDatabase,
  useDatabase,
  type Field,
  type ValueInput,
} from '@/database/api'
import { haptic } from '@/design/haptics'
import { ChoiceRows } from '@/forms/Choices'
import { DateField, ListField } from '@/forms/fields'
import { QuestionCard, without, type Problem } from '@/forms/QuestionCard'
import { useBack } from '@/forms/useBack'
import { color, space, type } from '@/theme'

/** A field's value as the form holds it. */
interface Draft {
  value?: string
  values?: string[]
}

const isFilled = (draft: Draft | undefined) =>
  (draft?.values?.length ?? 0) > 0 || !!draft?.value?.trim()

/**
 * A new entry in a database (`/database/<cmid>/add`): the fields CampusPulse can fill, checked by
 * the API one by one, added for good behind two questions. A file, a picture or a location is
 * added on Campus Virtual; an optional one stays empty.
 */
export default function AddEntryScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const online = useOnline()
  const snackbar = useSnackbar()
  const bar = useAppBarScroll()
  const cmid = Number(useLocalSearchParams<{ cmid: string }>().cmid)
  const { connected } = useConnected()
  const { data } = useDatabase(cmid, { enabled: connected && cmid > 0 })
  const [drafts, setDrafts] = useState<Record<number, Draft>>({})
  const [problems, setProblems] = useState<Record<number, Problem>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  /** Sent without knowing whether it arrived: looked up before it is sent again. */
  const [unsure, setUnsure] = useState(false)
  /** How many the student had before this one: one more means that this one arrived. */
  const before = useRef<number | null>(null)
  const scroll = useRef<KeyboardAwareScrollViewRef>(null)
  const places = useRef(new Map<number, number>())
  const listY = useRef(0)

  const fields = data?.fields.filter((field) => field.canFill) ?? []
  const left = data?.fields.filter((field) => !field.canFill) ?? []

  const back = () => {
    if (busy) return
    if (Object.values(drafts).some(isFilled)) setLeaving(true)
    else router.back()
  }
  useBack(back)

  const fail = (text: string) => {
    haptic('reject')
    setFailure(text)
    scroll.current?.scrollTo({ y: 0, animated: true })
  }
  const show = (found: Record<number, Problem>) => {
    haptic('reject')
    setProblems(found)
    const ids = fields.filter((field) => found[field.id]).map((field) => field.id)
    AccessibilityInfo.announceForAccessibility(t('forms.problems', { count: ids.length }))
    const y = places.current.get(ids[0] ?? -1)
    if (y !== undefined)
      scroll.current?.scrollTo({
        // Clear of the app bar, which the content runs under.
        y: Math.max(0, listY.current + y - insets.top - BAR - space.sm),
        animated: true,
      })
  }
  const ask = () => {
    setFailure(null)
    const missing = fields.filter((field) => field.required && !isFilled(drafts[field.id]))
    if (missing.length > 0)
      show(Object.fromEntries(missing.map((field) => [field.id, 'required' as const])))
    else setStep(1)
  }

  const refused = (error: unknown) => {
    const known = error instanceof ApiError ? error : null
    const body = (known?.body ?? {}) as {
      inputProblems?: { kind?: string; fieldId?: number | null }[]
      reasons?: string[]
      reason?: string | null
      detail?: string
    }
    if (known?.type === 'campus-virtual-invalid-input') {
      const found: Record<number, Problem> = {}
      for (const { kind, fieldId } of body.inputProblems ?? [])
        if (fieldId != null)
          found[fieldId] = kind === 'required' || kind === 'tooLong' ? kind : 'answer'
      if (Object.keys(found).length > 0) return show(found)
    }
    fail(
      body.reasons?.length
        ? body.reasons.map(moodleText).join(' ')
        : body.reason === 'needsCampusVirtual'
          ? t('database.reason.needsCampusVirtual')
          : body.detail
            ? moodleText(body.detail)
            : t('database.notAllowed'),
    )
  }

  /** Whether the entry is there, read again after no answer came. */
  const arrived = async () => {
    const now = await readDatabase(cmid)
    if (before.current === null) throw new Error('nothing to compare with')
    return now.myEntries > before.current
  }
  const add = async () => {
    if (!data) return
    before.current ??= data.myEntries
    const values = fields.flatMap((field): ValueInput[] => {
      const draft = drafts[field.id]
      if (!draft || !isFilled(draft)) return []
      return [
        field.kind === 'checkboxes' || field.kind === 'multiMenu'
          ? { fieldId: field.id, values: draft.values }
          : { fieldId: field.id, value: draft.value },
      ]
    })
    setBusy(true)
    const done = () => {
      haptic('success')
      snackbar(t('database.added'))
      added(data)
      router.back()
    }
    try {
      if (!(unsure && (await arrived()))) await addEntry(cmid, values)
      return done()
    } catch (error) {
      if (!mayHaveHappened(error)) refused(error)
      else {
        const there = await arrived().catch(() => null)
        if (there) return done()
        setUnsure(there === null)
        fail(t(there === null ? 'database.unsure' : 'database.addFailed'))
      }
    }
    setBusy(false)
    setStep(0)
  }

  return (
    <View style={styles.screen}>
      <KeyboardAwareScrollView
        ref={scroll}
        onScroll={bar.onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        bottomOffset={space.xl}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + BAR + space.sm, paddingBottom: insets.bottom + space.xxl },
        ]}
      >
        {failure ? <Banner tone="error">{failure}</Banner> : null}
        <View
          style={styles.list}
          onLayout={(e) => {
            listY.current = e.nativeEvent.layout.y
          }}
        >
          {fields.map((field) => (
            <View
              key={field.id}
              onLayout={(e) => {
                places.current.set(field.id, e.nativeEvent.layout.y)
              }}
            >
              <QuestionCard
                text={field.name}
                hint={field.description}
                required={field.required}
                problem={problems[field.id] ?? null}
                field
              >
                <FieldInput
                  field={field}
                  draft={drafts[field.id] ?? {}}
                  disabled={busy}
                  onDraft={(draft) => {
                    setDrafts((all) => ({ ...all, [field.id]: draft }))
                    setProblems((all) => without(all, field.id))
                  }}
                />
              </QuestionCard>
            </View>
          ))}
        </View>
        {left.length > 0 ? (
          <Text style={[type.bodyS, styles.muted]}>
            {t('database.leftOut', { fields: left.map((field) => field.name).join(', ') })}
          </Text>
        ) : null}
        <Button
          label={online ? t('database.addEntry') : t('forum.needsConnection')}
          icon="add"
          size="lg"
          disabled={busy || !online || !data}
          onPress={ask}
        />
      </KeyboardAwareScrollView>
      <TopAppBar
        title={t('database.newEntry')}
        scrollY={bar.scrollY}
        onBack={back}
        backLabel={t('nav.back')}
      />
      <Dialog
        open={step > 0}
        onClose={() => setStep(0)}
        busy={busy}
        icon="add"
        title={
          step === 2
            ? t('database.confirm.finalTitle')
            : t('database.confirm.title', { name: data?.name ?? '' })
        }
        actions={
          <>
            <Button
              label={t('forms.cancel')}
              variant="text"
              disabled={busy}
              onPress={() => setStep(0)}
            />
            <Button
              label={t(step === 2 ? 'database.addEntry' : 'forms.continue')}
              variant="text"
              loading={busy}
              onPress={() => {
                if (step === 1) setStep(2)
                else void add()
              }}
            />
          </>
        }
      >
        {step === 2
          ? t('database.confirm.final')
          : t(data?.needsApproval ? 'database.confirm.bodyApproval' : 'database.confirm.body')}
      </Dialog>
      <Dialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t('database.leave.title')}
        actions={
          <>
            <Button
              label={t('forms.leave.stay')}
              variant="text"
              onPress={() => setLeaving(false)}
            />
            <Button
              label={t('database.leave.discard')}
              variant="textDanger"
              onPress={() => router.back()}
            />
          </>
        }
      >
        {t('database.leave.body')}
      </Dialog>
    </View>
  )
}

/** A field's control, by its kind. */
function FieldInput({
  field,
  draft,
  disabled,
  onDraft,
}: {
  field: Field
  draft: Draft
  disabled: boolean
  onDraft: (draft: Draft) => void
}) {
  const common = { label: field.name, disabled }
  const items = field.options.map((option) => ({ value: option, label: option }))
  switch (field.kind) {
    case 'menu':
      return (
        <ListField
          {...common}
          items={items}
          value={draft.value}
          onChange={(value) => onDraft({ value })}
        />
      )
    case 'date':
      return <DateField {...common} value={draft.value} onChange={(value) => onDraft({ value })} />
    case 'radioButtons':
      return (
        <ChoiceRows
          {...common}
          items={items}
          chosen={draft.value ? [draft.value] : []}
          onChoose={([value]) => onDraft({ value })}
        />
      )
    case 'checkboxes':
    case 'multiMenu':
      return (
        <ChoiceRows
          {...common}
          several
          items={items}
          chosen={draft.values ?? []}
          onChoose={(values) => onDraft({ values })}
        />
      )
    default:
      return (
        <TextField
          label={field.name}
          labelHidden
          editable={!disabled}
          multiline={field.kind === 'textArea'}
          keyboardType={
            field.kind === 'number' ? 'decimal-pad' : field.kind === 'url' ? 'url' : undefined
          }
          autoCapitalize={field.kind === 'url' ? 'none' : undefined}
          value={draft.value ?? ''}
          onChangeText={(value) => onDraft({ value })}
        />
      )
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { gap: space.lg, paddingHorizontal: space.lg },
  list: { gap: space.md },
  muted: { color: color.onSurfaceVariant },
})
