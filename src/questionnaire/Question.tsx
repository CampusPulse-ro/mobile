import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { hasPicture, moodleText } from '@/activity/html'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { ChoicePills, ChoiceRows } from '@/forms/Choices'
import { DateField, ListField, SliderField } from '@/forms/fields'
import { QuestionCard, type Problem } from '@/forms/QuestionCard'
import { HtmlContent } from '@/html/HtmlContent'
import { color, space, type } from '@/theme'

import type { Draft } from './answers'
import type { Question } from './api'

/**
 * A question of a questionnaire, by its kind: choices as rows (an "other" opens its own text), a
 * list, a rating as rows of pills (an Osgood scale between its two ends), a slider, a text, an
 * essay, a number, a date. A label is only the teacher's text.
 */
export function QuestionnaireQuestion({
  question,
  courseId,
  draft = {},
  onDraft,
  problem,
  disabled,
}: {
  question: Question
  courseId: number
  draft?: Draft
  onDraft: (draft: Draft) => void
  problem: Problem | null
  disabled: boolean
}) {
  const { t } = useTranslation()
  if (question.kind === 'label')
    return <HtmlContent html={question.html} lines={null} courseId={courseId} />
  const label = moodleText(question.html)
  const field = { label, disabled }
  let control
  switch (question.kind) {
    case 'yesNo':
    case 'oneChoice':
    case 'severalChoices': {
      const several = question.kind === 'severalChoices'
      control = (
        <ChoiceRows
          {...field}
          items={question.options}
          several={several}
          chosen={several ? (draft.values ?? []) : draft.value ? [draft.value] : []}
          courseId={courseId}
          onChoose={(values) =>
            onDraft(several ? { ...draft, values } : { ...draft, value: values[0] })
          }
          other={{
            value: draft.other ?? '',
            label: (option) => t('questionnaire.otherText', { option }),
            onChange: (other) => onDraft({ ...draft, other }),
          }}
        />
      )
      break
    }
    case 'dropdown':
      control = (
        <ListField
          {...field}
          items={question.options}
          value={draft.value}
          onChange={(value) => onDraft({ value })}
        />
      )
      break
    case 'rate':
      control = (
        <View style={styles.rating}>
          {question.rows.map((row) => {
            const ends = [row.leftLabel, row.rightLabel].filter(Boolean).join(' – ')
            const name = moodleText(row.html) || ends
            return (
              <View key={row.id} style={styles.row}>
                {hasPicture(row.html) ? (
                  <HtmlContent html={row.html} lines={null} courseId={courseId} />
                ) : (
                  <Text style={[type.bodyM, styles.ink]}>{name}</Text>
                )}
                <ChoicePills
                  label={name}
                  disabled={disabled}
                  items={question.columns.map((column) => ({
                    value: column.value,
                    label: column.label,
                    apart: column.notApplicable,
                  }))}
                  chosen={draft.rows?.[row.id] === undefined ? [] : [draft.rows[row.id]!]}
                  onChoose={([value]) =>
                    onDraft({ rows: { ...draft.rows, [row.id]: value ?? '' } })
                  }
                />
              </View>
            )
          })}
        </View>
      )
      break
    case 'slider': {
      const { slider } = question
      const value = Number(draft.value ?? slider?.min ?? 0)
      control = slider ? (
        <>
          <SliderField
            {...field}
            value={value}
            min={slider.min}
            max={slider.max}
            step={slider.step}
            ends={[slider.leftLabel, slider.centerLabel, slider.rightLabel]}
            onChange={(next) => onDraft({ value: String(next) })}
          />
          <Text style={[type.titleM, styles.ink]}>
            {t('questionnaire.sliderValue', { value: String(value) })}
          </Text>
        </>
      ) : null
      break
    }
    case 'date':
      control = (
        <DateField {...field} value={draft.value} onChange={(value) => onDraft({ value })} />
      )
      break
    default:
      control = (
        <TextField
          label={label}
          labelHidden
          editable={!disabled}
          multiline={question.kind === 'essay'}
          keyboardType={question.kind === 'number' ? 'decimal-pad' : undefined}
          value={draft.value ?? ''}
          onChangeText={(value) => onDraft({ value })}
          // Untouched it goes back as it came, and keeps it.
          hint={
            question.answerHasFormatting && draft.value !== question.answer?.value
              ? t('questionnaire.losesFormatting')
              : undefined
          }
        />
      )
  }
  return (
    <QuestionCard
      number={question.number}
      html={question.html}
      required={question.required}
      // Campus Virtual takes a rating only whole, and says no more than "something is wrong".
      problem={
        problem === 'answer' && question.rows.some((row) => !draft.rows?.[row.id])
          ? 'rows'
          : problem
      }
      courseId={courseId}
    >
      {control}
    </QuestionCard>
  )
}

const styles = StyleSheet.create({
  rating: { gap: space.lg },
  row: { gap: space.sm },
  ink: { color: color.onSurface },
})
