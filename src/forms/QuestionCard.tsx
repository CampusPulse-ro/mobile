import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { HtmlContent } from '@/html/HtmlContent'
import { color, radius, space, type } from '@/theme'

/** What is wrong with an answer: left out though it is asked for, not one it takes, too long, or a
 * rating with rows left out. */
export type Problem = 'required' | 'answer' | 'tooLong' | 'rows'

/** What's wrong, without this question: it is being answered. */
export function without(problems: Record<number, Problem>, id: number) {
  const rest = { ...problems }
  delete rest[id]
  return rest
}

/** A question to answer: its number and text, "Required", what's wrong, and its control. */
export function QuestionCard({
  number,
  text,
  html,
  required,
  hint,
  problem,
  field = false,
  courseId,
  children,
}: {
  number?: string | null
  text?: string
  html?: string
  required: boolean
  hint?: string | null
  problem: Problem | null
  /** A field to fill in, not a question: what's wrong is said so. */
  field?: boolean
  courseId?: number | null
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <View style={[styles.card, problem !== null && styles.wrong]}>
      <View style={styles.prompt}>
        <View style={styles.line}>
          {number ? (
            <Text style={[type.bodyL, styles.muted]}>{t('forms.number', { number })}</Text>
          ) : null}
          <View style={styles.flex}>
            {html ? (
              <HtmlContent html={html} lines={null} courseId={courseId} />
            ) : (
              <Text style={[type.bodyL, styles.ink]}>{text}</Text>
            )}
          </View>
        </View>
        {required ? <Text style={[type.labelM, styles.muted]}>{t('forms.required')}</Text> : null}
        {hint ? <Text style={[type.bodyS, styles.muted]}>{hint}</Text> : null}
      </View>
      {problem ? (
        <View style={styles.problem}>
          <Icon name="error" size={18} color={color.error} />
          <Text style={[type.bodyM, styles.error, styles.flex]}>
            {t(field ? `forms.fieldProblem.${problem}` : `forms.problem.${problem}`)}
          </Text>
        </View>
      ) : null}
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: color.surfaceContainer,
  },
  wrong: { borderColor: color.error },
  prompt: { gap: space.xs },
  line: { flexDirection: 'row', gap: space.sm },
  problem: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
})
