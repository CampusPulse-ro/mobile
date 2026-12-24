import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'

import { hasPicture, moodleText } from '@/activity/html'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { haptic } from '@/design/haptics'
import { HtmlContent } from '@/html/HtmlContent'
import { color, radius, space, type } from '@/theme'

/** An option of a question: its text, or the teacher's HTML (a picture or a formula in it). */
export interface ChoiceItem {
  value: string
  label?: string
  html?: string
  /** "Other": choosing it opens a text of its own. */
  other?: boolean
  /** Its number or letter, as the teacher set it ("a."). */
  prefix?: string
  /** A checked quiz question: whether it is right, and what the teacher says about it. */
  correct?: boolean | null
  feedbackHtml?: string | null
}

export const nameOf = (item: ChoiceItem) => item.label ?? moodleText(item.html ?? '')

/** The value(s) after a tap: a radio is chosen, a check box turned on or off. */
export const toggled = (chosen: string[], value: string, several: boolean) =>
  !several
    ? [value]
    : chosen.includes(value)
      ? chosen.filter((v) => v !== value)
      : [...chosen, value]

/**
 * Options as rows, one (radio) or several (check boxes) of them chosen. A chosen "other" has its
 * text field right under it.
 */
export function ChoiceRows({
  items,
  chosen,
  several = false,
  disabled = false,
  label,
  courseId,
  onChoose,
  other,
}: {
  items: ChoiceItem[]
  chosen: string[]
  several?: boolean
  disabled?: boolean
  /** The question, for TalkBack. */
  label: string
  courseId?: number | null
  onChoose: (values: string[]) => void
  other?: { value: string; label: (option: string) => string; onChange: (text: string) => void }
}) {
  const { t } = useTranslation()
  return (
    <View
      style={styles.rows}
      accessibilityRole={several ? undefined : 'radiogroup'}
      accessibilityLabel={label}
    >
      {items.map((item) => {
        const on = chosen.includes(item.value)
        const text = nameOf(item)
        return (
          <View key={item.value}>
            <Pressable
              accessibilityRole={several ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: on, disabled }}
              accessibilityLabel={[
                item.prefix,
                text,
                item.correct == null
                  ? null
                  : t(item.correct ? 'quiz.state.correct' : 'quiz.state.incorrect'),
                item.feedbackHtml ? moodleText(item.feedbackHtml) : null,
              ]
                .filter(Boolean)
                .join(' ')}
              disabled={disabled}
              onPress={() => {
                haptic('selection')
                onChoose(toggled(chosen, item.value, several))
              }}
              style={({ pressed }) => [styles.row, on && styles.on, pressed && styles.pressed]}
            >
              <Icon
                name={
                  several
                    ? on
                      ? 'checkBox'
                      : 'checkBoxOutlineBlank'
                    : on
                      ? 'radioButtonChecked'
                      : 'radioButtonUnchecked'
                }
                color={on ? color.primary : color.onSurfaceVariant}
              />
              <View style={styles.flex}>
                <View style={styles.line}>
                  {item.prefix ? (
                    <Text style={[type.bodyL, styles.muted]}>{item.prefix}</Text>
                  ) : null}
                  <View style={styles.flex}>
                    {item.html && hasPicture(item.html) ? (
                      <HtmlContent html={item.html} lines={null} courseId={courseId} />
                    ) : (
                      <Text style={[type.bodyL, styles.ink]}>{text}</Text>
                    )}
                  </View>
                </View>
                {item.correct == null ? null : (
                  <Text
                    style={[type.labelM, { color: item.correct ? color.success : color.error }]}
                  >
                    {t(item.correct ? 'quiz.state.correct' : 'quiz.state.incorrect')}
                  </Text>
                )}
                {item.feedbackHtml ? (
                  <Text style={[type.bodyM, styles.muted]}>{moodleText(item.feedbackHtml)}</Text>
                ) : null}
              </View>
            </Pressable>
            {item.other && on && other ? (
              <View style={styles.other}>
                <TextField
                  label={other.label(text)}
                  raised
                  editable={!disabled}
                  value={other.value}
                  onChangeText={other.onChange}
                />
              </View>
            ) : null}
          </View>
        )
      })}
    </View>
  )
}

/**
 * Short options as pills that wrap: a rating's columns, options the teacher laid out side by side,
 * a session's statuses. `apart` sets one off from the rest (N/A).
 */
export function ChoicePills({
  items,
  chosen,
  several = false,
  disabled = false,
  label,
  onChoose,
}: {
  items: (ChoiceItem & { apart?: boolean })[]
  chosen: string[]
  several?: boolean
  disabled?: boolean
  label: string
  onChoose: (values: string[]) => void
}) {
  return (
    <View
      style={styles.pills}
      accessibilityRole={several ? undefined : 'radiogroup'}
      accessibilityLabel={label}
    >
      {items.map((item) => {
        const on = chosen.includes(item.value)
        const text = nameOf(item)
        return (
          <Pressable
            key={item.value}
            accessibilityRole={several ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: on, disabled }}
            accessibilityLabel={`${label}: ${text}`}
            disabled={disabled}
            hitSlop={4}
            onPress={() => {
              haptic('selection')
              onChoose(toggled(chosen, item.value, several))
            }}
            style={({ pressed }) => [
              styles.pill,
              on && styles.pillOn,
              item.apart && styles.apart,
              pressed && styles.pressed,
            ]}
          >
            {on ? <Icon name="check" size={16} color={color.onSecondaryContainer} /> : null}
            <Text
              style={[type.labelL, { color: on ? color.onSecondaryContainer : color.onSurface }]}
            >
              {text}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  rows: { gap: 2, borderRadius: radius.lg, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    gap: space.md,
    minHeight: 52,
    padding: space.md,
    borderRadius: radius.xs,
    backgroundColor: color.surfaceContainerHigh,
  },
  on: { backgroundColor: color.surfaceContainerHighest },
  pressed: { opacity: 0.8 },
  other: {
    padding: space.md,
    paddingTop: space.xs,
    backgroundColor: color.surfaceContainerHigh,
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 40,
    minWidth: 48,
    paddingHorizontal: space.md,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: color.outline,
  },
  pillOn: { borderColor: 'transparent', backgroundColor: color.secondaryContainer },
  apart: { marginLeft: space.sm },
  line: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
