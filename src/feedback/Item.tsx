import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { ChoicePills, ChoiceRows } from '@/forms/Choices'
import { ListField } from '@/forms/fields'
import { QuestionCard, type Problem } from '@/forms/QuestionCard'
import { HtmlContent } from '@/html/HtmlContent'
import { color, radius, space, type } from '@/theme'

import type { Draft, FeedbackItem } from './api'

/**
 * An item of a feedback page, by its kind: the teacher's text, what Campus Virtual fills in
 * itself, choices (side by side when the teacher laid them out so), a list, a rating, a number with
 * its range, a text with its length.
 */
export function FeedbackQuestion({
  item,
  courseId,
  draft = {},
  onDraft,
  problem,
  disabled,
}: {
  item: FeedbackItem
  courseId: number
  draft?: Draft
  onDraft: (draft: Draft) => void
  problem: Problem | null
  disabled: boolean
}) {
  const { t } = useTranslation()
  if (item.kind === 'label')
    return item.html ? <HtmlContent html={item.html} lines={null} courseId={courseId} /> : null
  if (item.kind === 'info')
    return (
      <View style={styles.info} accessible>
        <Text style={[type.bodyM, styles.muted]}>{item.text}</Text>
        <Text style={[type.bodyL, styles.ink]}>{item.answer?.value ?? ''}</Text>
      </View>
    )

  const field = { label: item.text, disabled }
  let control
  switch (item.kind) {
    case 'oneChoice':
    case 'severalChoices':
    case 'rated': {
      const several = item.kind === 'severalChoices'
      const Choices = item.horizontal ? ChoicePills : ChoiceRows
      control = (
        <Choices
          {...field}
          items={item.options}
          several={several}
          chosen={several ? (draft.values ?? []) : draft.value ? [draft.value] : []}
          onChoose={(values) => onDraft(several ? { values } : { value: values[0] })}
        />
      )
      break
    }
    case 'dropdown':
      control = (
        <ListField
          {...field}
          items={item.options}
          value={draft.value}
          onChange={(value) => onDraft({ value })}
        />
      )
      break
    default:
      control = (
        <TextField
          label={item.text}
          labelHidden
          editable={!disabled}
          multiline={item.kind === 'textArea'}
          keyboardType={item.kind === 'number' ? 'decimal-pad' : undefined}
          maxLength={item.kind === 'number' ? undefined : (item.maxLength ?? undefined)}
          value={draft.value ?? ''}
          onChangeText={(value) => onDraft({ value })}
        />
      )
  }
  const hint =
    item.kind === 'number' && item.min !== null && item.max !== null
      ? t('feedbackActivity.range', { min: item.min, max: item.max })
      : // A text area's length is a limit only when the teacher set one.
        (item.kind === 'text' || item.kind === 'textArea') &&
          item.maxLength !== null &&
          item.maxLength < 10_000
        ? t('feedbackActivity.maxLength', { count: item.maxLength })
        : null
  return (
    <QuestionCard
      number={item.number === null ? null : String(item.number)}
      text={item.text}
      required={item.required}
      hint={hint}
      problem={problem}
    >
      {control}
    </QuestionCard>
  )
}

const styles = StyleSheet.create({
  info: {
    gap: 2,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
