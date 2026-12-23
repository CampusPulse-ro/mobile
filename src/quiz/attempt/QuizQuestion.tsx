import { useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View, type TextInput } from 'react-native'

import { hasPicture, moodleText } from '@/activity/html'
import type { PickedFile } from '@/campusVirtual/api'
import { Button, IconButton } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { ChoiceRows } from '@/forms/Choices'
import { ListField } from '@/forms/fields'
import { HtmlContent } from '@/html/HtmlContent'
import { color, radius, space, type } from '@/theme'

import { num, STATE_LOOK } from '../text'
import type { Input, Question } from './api'
import { Blanks } from './Blanks'
import type { Draft } from './draft'
import { Essay } from './Essay'
import { Ordering } from './Ordering'

/**
 * A question of an attempt (`mobile-d/05` §5.1, the web's `QuestionFrame`): its number, marks and
 * flag, its text, the control for its type, and once it is checked how it went, with the teacher's
 * feedback and another try when the quiz gives one. `locked`: the time ran out, nothing changes.
 */
export function QuizQuestion({
  attemptId,
  question,
  draft,
  onDraft,
  onUseMine,
  refused,
  locked,
  busy,
  uploading,
  courseId,
  onFlag,
  onCheck,
  onTryAgain,
  onAttach,
}: {
  attemptId: number
  question: Question
  draft: Draft
  onDraft: (draft: Draft) => void
  /** Shows the student's own answer again, when a newer one from elsewhere replaced it. */
  onUseMine: (() => void) | null
  /** Campus Virtual doesn't take this answer: it isn't sent again until it changes. */
  refused: boolean
  locked: boolean
  /** Being checked: nothing changes meanwhile. */
  busy: boolean
  /** An essay's files are on their way; its text can be written on. */
  uploading: boolean
  courseId: number
  onFlag: (flagged: boolean) => void
  onCheck: () => void
  onTryAgain: () => void
  onAttach: (keep: string[], files: PickedFile[]) => Promise<void>
}) {
  const { t } = useTranslation()
  const { input, mark, maxMark } = question
  if (question.blockedByPrevious)
    return (
      <View style={styles.card}>
        <Text style={[type.bodyM, styles.muted]}>{t('quiz.blocked')}</Text>
      </View>
    )
  if (question.type === 'description')
    return <HtmlContent html={question.html} lines={null} courseId={courseId} />

  const checked = question.feedbackHtml !== null || question.rightAnswerHtml !== null
  // Checked with tries left, it isn't graded yet: the feedback says how it went, not a state.
  const graded = ['correct', 'partial', 'incorrect'].includes(question.state)
  const look = STATE_LOOK[question.state]
  const inText = input?.kind === 'gaps' || (input?.kind === 'text' && input.inline === true)
  const disabled = locked || busy || !input || input.readOnly
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.flex} accessible accessibilityRole="header">
          <Text style={[type.titleM, styles.ink]}>
            {t('quiz.question', { number: question.number })}
          </Text>
          {maxMark !== null ? (
            <Text style={[type.labelM, styles.muted]}>
              {mark === null
                ? t('quiz.marks', { count: maxMark, value: num(maxMark) })
                : t('quiz.markOf', { mark: num(mark), max: num(maxMark) })}
            </Text>
          ) : null}
        </View>
        <IconButton
          icon="pushPin"
          label={t(question.flagged ? 'quiz.unflag' : 'quiz.flag')}
          selected={question.flagged}
          tint={question.flagged ? color.tertiary : undefined}
          disabled={locked}
          onPress={() => onFlag(!question.flagged)}
        />
      </View>
      {question.html && !inText ? (
        <HtmlContent html={question.html} lines={null} courseId={courseId} />
      ) : null}
      {input ? (
        <Control
          attemptId={attemptId}
          question={question}
          input={input}
          draft={draft}
          onDraft={onDraft}
          disabled={disabled}
          uploading={uploading}
          courseId={courseId}
          onAttach={onAttach}
        />
      ) : null}
      {refused ? (
        <View style={styles.line} accessibilityLiveRegion="polite">
          <Icon name="error" size={18} color={color.error} />
          <Text style={[type.bodyM, styles.error, styles.flex]}>{t('quiz.refused.here')}</Text>
        </View>
      ) : null}
      {onUseMine && !disabled ? (
        <View style={styles.aside}>
          <Text style={[type.bodyM, styles.muted]}>{t('quiz.aside.about')}</Text>
          <Button label={t('quiz.aside.use')} variant="text" size="sm" onPress={onUseMine} />
        </View>
      ) : null}
      {question.validationError ? (
        <View style={styles.line} accessibilityLiveRegion="polite">
          <Icon name="error" size={18} color={color.error} />
          <Text style={[type.bodyM, styles.error, styles.flex]}>
            {moodleText(question.validationError)}
          </Text>
        </View>
      ) : null}
      {checked ? (
        <View style={styles.feedback} accessibilityLiveRegion="polite">
          {graded || !question.canTryAgain ? (
            <View style={styles.line}>
              <Icon name={look.icon} size={20} color={look.tint} />
              <Text style={[type.labelL, { color: look.tint }]}>
                {t(`quiz.state.${question.state}`)}
              </Text>
            </View>
          ) : null}
          {question.feedbackHtml ? (
            <HtmlContent
              html={question.feedbackHtml}
              lines={null}
              textStyle={type.bodyM}
              courseId={courseId}
            />
          ) : null}
          {question.rightAnswerHtml ? (
            <HtmlContent
              html={question.rightAnswerHtml}
              lines={null}
              textStyle={type.bodyM}
              courseId={courseId}
            />
          ) : null}
        </View>
      ) : null}
      {(question.canCheck || question.canTryAgain) && !locked ? (
        <View style={styles.actions}>
          {question.canCheck ? (
            <Button
              label={t('quiz.check')}
              icon="check"
              variant="tonal"
              loading={busy}
              onPress={onCheck}
            />
          ) : null}
          {question.canTryAgain ? (
            <Button
              label={t('quiz.tryAgain')}
              icon="refresh"
              variant="tonal"
              loading={busy}
              onPress={onTryAgain}
            />
          ) : null}
          {question.triesLeft !== null ? (
            <Text style={[type.bodyM, styles.muted]}>
              {t('quiz.triesLeft', { count: question.triesLeft })}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

function Control({
  attemptId,
  question,
  input,
  draft,
  onDraft,
  disabled,
  uploading,
  courseId,
  onAttach,
}: {
  attemptId: number
  question: Question
  input: Input
  draft: Draft
  onDraft: (draft: Draft) => void
  disabled: boolean
  uploading: boolean
  courseId: number
  onAttach: (keep: string[], files: PickedFile[]) => Promise<void>
}): ReactNode {
  const { t } = useTranslation()
  const field = useRef<TextInput>(null)
  const label = t('quiz.question', { number: question.number })
  switch (input.kind) {
    case 'oneChoice':
    case 'severalChoices': {
      const several = input.kind === 'severalChoices'
      const chosen = several ? (draft.choices ?? []) : draft.choice ? [draft.choice] : []
      return (
        <View style={styles.choices}>
          <ChoiceRows
            items={(input.options ?? []).map((option) => ({
              ...option,
              label: undefined,
              prefix: option.label,
            }))}
            several={several}
            chosen={chosen}
            label={label}
            disabled={disabled}
            courseId={courseId}
            onChoose={(values) =>
              onDraft(several ? { choices: values } : { choice: values[0] ?? null })
            }
          />
          {!several && input.canClear && chosen.length > 0 && !disabled ? (
            <View style={styles.start}>
              <Button
                label={t('quiz.clearChoice')}
                variant="text"
                size="sm"
                onPress={() => onDraft({ choice: null })}
              />
            </View>
          ) : null}
        </View>
      )
    }
    case 'text': {
      const numeric = /^(numerical|calculated|calculatedsimple)$/.test(question.type)
      return (
        <View style={styles.choices}>
          {input.inline ? (
            <OneBlank
              html={question.html}
              value={draft.text?.trim() || null}
              correct={input.correct ?? null}
              courseId={courseId}
              onPress={() => field.current?.focus()}
            />
          ) : null}
          <TextField
            ref={field}
            label={t('quiz.answer')}
            raised
            editable={!disabled}
            // Not a number pad: "29,7 cm" and "1,5e-3" are answers too.
            keyboardType={numeric ? 'numbers-and-punctuation' : undefined}
            autoCapitalize="none"
            autoCorrect={false}
            value={draft.text ?? ''}
            onChangeText={(text) => onDraft({ ...draft, text })}
          />
          {input.units?.length ? (
            <ListField
              items={input.units.map((unit) => ({ value: unit, label: unit }))}
              value={draft.unit ?? undefined}
              label={t('quiz.unit')}
              disabled={disabled}
              onChange={(unit) => onDraft({ ...draft, unit: unit ?? null })}
            />
          ) : null}
        </View>
      )
    }
    case 'essay':
      return input.essay ? (
        <Essay
          name={`quiz-${attemptId}-${question.slot}`}
          input={input.essay}
          text={draft.text ?? ''}
          disabled={disabled}
          uploading={uploading}
          courseId={courseId}
          onText={(text) => onDraft({ text })}
          onAttach={onAttach}
        />
      ) : null
    case 'matching': {
      const parts = draft.parts ?? {}
      return (
        <View style={styles.stems}>
          {(input.stems ?? []).map((stem) => (
            <View key={stem.id} style={styles.stem}>
              <View style={styles.line}>
                <View style={styles.flex}>
                  {hasPicture(stem.html) ? (
                    <HtmlContent html={stem.html} lines={null} courseId={courseId} />
                  ) : (
                    <Text style={[type.bodyL, styles.ink]}>{moodleText(stem.html)}</Text>
                  )}
                </View>
                {stem.correct === null ? null : (
                  <Icon
                    name={stem.correct ? 'check' : 'close'}
                    size={20}
                    color={stem.correct ? color.success : color.error}
                  />
                )}
              </View>
              <ListField
                items={(input.options ?? []).map(({ value, html }) => ({ value, html }))}
                value={parts[stem.id]?.[0]}
                label={moodleText(stem.html)}
                disabled={disabled}
                onChange={(value) =>
                  onDraft({ parts: { ...parts, [stem.id]: value === undefined ? [] : [value] } })
                }
              />
            </View>
          ))}
        </View>
      )
    }
    case 'ordering':
      return (
        <Ordering
          items={input.items ?? []}
          order={draft.order ?? []}
          disabled={disabled}
          courseId={courseId}
          onChange={(order) => onDraft({ order })}
        />
      )
    case 'gaps':
      return (
        <Blanks
          html={question.html}
          input={input}
          parts={draft.parts ?? {}}
          disabled={disabled}
          courseId={courseId}
          onChange={(parts) => onDraft({ parts })}
        />
      )
    default:
      return null
  }
}

/** A text with one blank, which shows what is typed under it. */
function OneBlank({
  html,
  courseId,
  ...blank
}: {
  html: string
  value: string | null
  correct: boolean | null
  courseId: number
  onPress: () => void
}) {
  return (
    <HtmlContent
      html={html}
      lines={null}
      courseId={courseId}
      gaps={new Map([['answer', { ...blank, number: null }]])}
    />
  )
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  choices: { gap: space.sm },
  stems: { gap: space.lg },
  stem: { gap: space.sm },
  feedback: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceContainerHigh,
  },
  aside: { alignItems: 'flex-start', gap: space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md },
  start: { alignItems: 'flex-start' },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
})
