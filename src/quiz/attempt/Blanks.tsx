import { useCallback, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View, type TextInput } from 'react-native'

import { moodleText } from '@/activity/html'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { ChoiceRows } from '@/forms/Choices'
import { ListField } from '@/forms/fields'
import { HtmlContent, type GapText } from '@/html/HtmlContent'
import { color, space, type } from '@/theme'

import type { Gap, Input } from './api'

/**
 * A text with blanks (cloze, select missing words, drag words): the text with each blank's answer
 * in its place, then a control per blank, numbered as in the text. On a phone a blank in a line is
 * too small to type or drag into, so tapping it opens its control: the list of its options or of
 * the words that fit it, or its field.
 */
export function Blanks({
  html,
  input,
  parts,
  disabled,
  courseId,
  onChange,
}: {
  html: string
  input: Input
  parts: Record<string, string[]>
  disabled: boolean
  courseId: number
  onChange: (parts: Record<string, string[]>) => void
}) {
  const { t } = useTranslation()
  const gaps = useMemo(() => input.gaps ?? [], [input.gaps])
  const words = input.dragChoices ?? []
  const openers = useRef(new Map<string, () => void>())

  const itemsOf = (gap: Gap) =>
    gap.kind === 'drop'
      ? words
          // A word in another blank is taken, unless it can be used again.
          .filter(
            (word) =>
              word.group === gap.group &&
              (word.infinite ||
                !gaps.some(
                  (other) =>
                    other.id !== gap.id &&
                    other.group === gap.group &&
                    parts[other.id]?.includes(word.value),
                )),
          )
          .map((word) => ({ value: word.value, html: word.html }))
      : gap.options.map((option) => ({ value: option.value, html: option.html }))
  const saidIn = (gap: Gap) => {
    const values = parts[gap.id] ?? []
    if (gap.kind === 'text') return values[0]?.trim() || null
    const all = gap.kind === 'drop' ? words.filter((word) => word.group === gap.group) : gap.options
    const said = values
      .map((value) => all.find((item) => item.value === value)?.html)
      .filter((item) => item !== undefined)
      .map(moodleText)
    return said.join(', ') || null
  }

  const inText = new Map<string, GapText>(
    gaps.map((gap, i) => [
      gap.id,
      {
        value: saidIn(gap),
        number: i + 1,
        correct: gap.correct,
        onPress: () => openers.current.get(gap.id)?.(),
      },
    ]),
  )
  return (
    <View style={styles.view}>
      <HtmlContent html={html} lines={null} courseId={courseId} gaps={inText} />
      {gaps.map((gap, i) => (
        <View key={gap.id} style={styles.blank}>
          <Text style={[type.labelL, styles.number]}>{i + 1}</Text>
          <View style={styles.flex}>
            <BlankControl
              gap={gap}
              label={t('quiz.gap', { n: i + 1, count: gaps.length })}
              items={itemsOf(gap)}
              values={parts[gap.id] ?? []}
              disabled={disabled}
              courseId={courseId}
              onChange={(values) => onChange({ ...parts, [gap.id]: values })}
              openers={openers}
            />
          </View>
        </View>
      ))}
    </View>
  )
}

function BlankControl({
  gap,
  label,
  items,
  values,
  disabled,
  courseId,
  onChange,
  openers,
}: {
  gap: Gap
  label: string
  items: { value: string; html: string }[]
  values: string[]
  disabled: boolean
  courseId: number
  onChange: (values: string[]) => void
  openers: { current: Map<string, () => void> }
}) {
  const field = useRef<TextInput>(null)
  const { id } = gap
  const opener = useCallback(
    (open: () => void) => {
      openers.current.set(id, open)
    },
    [openers, id],
  )
  switch (gap.kind) {
    case 'text':
      return (
        <TextField
          ref={(input) => {
            field.current = input
            openers.current.set(id, () => field.current?.focus())
          }}
          label={label}
          labelHidden
          raised
          editable={!disabled}
          autoCapitalize="none"
          autoCorrect={false}
          value={values[0] ?? ''}
          onChangeText={(text) => onChange([text])}
        />
      )
    case 'radio':
    case 'checkbox':
      return (
        <ChoiceRows
          items={items}
          several={gap.kind === 'checkbox'}
          chosen={values}
          label={label}
          disabled={disabled}
          courseId={courseId}
          onChoose={onChange}
        />
      )
    default:
      return (
        <ListField
          items={items}
          value={values[0]}
          label={label}
          disabled={disabled}
          onChange={(value) => onChange(value === undefined ? [] : [value])}
          opener={opener}
        />
      )
  }
}

const styles = StyleSheet.create({
  view: { gap: space.md },
  blank: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  number: { minWidth: 16, textAlign: 'center', color: color.onSurfaceVariant },
  flex: { flex: 1 },
})
