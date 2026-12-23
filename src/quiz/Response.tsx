import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { HtmlContent } from '@/html/HtmlContent'
import { decodeEntities } from '@/html/parse'
import { color, radius, space, type } from '@/theme'

import type { QuizResponse } from './api'

const attribute = (tag: string, name: string) =>
  new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(2).find(Boolean) ??
  ''
const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Gap and cloze questions come back as Moodle draws their review: the answers in disabled form
 * fields, and empty links that open feedback by script. As text instead, the answers in bold.
 */
export function frozen(html: string, blank: string): string {
  const answer = (value: string) =>
    ` <strong>${value.trim() ? escape(decodeEntities(value).trim()) : `[${escape(blank)}]`}</strong> `
  return (
    html
      .replace(/<select[\s\S]*?<\/select>/gi, (field) => {
        const chosen = /<option[^>]*\sselected[^>]*>([\s\S]*?)<\/option>/i.exec(field)?.[1] ?? ''
        return answer(chosen.replace(/<[^>]*>/g, ''))
      })
      .replace(/<input[^>]*>/gi, (field) => {
        switch (attribute(field, 'type').toLowerCase()) {
          case 'text':
          case '':
            return answer(attribute(field, 'value'))
          case 'radio':
          case 'checkbox':
            return /\schecked/i.test(field) ? '● ' : '○ '
          default:
            return ''
        }
      })
      // A gap whose word Moodle draws by script: at least where it is.
      .replace(/<span>(\s|&nbsp;)*<\/span>/gi, ' ____ ')
      .replace(/<a[^>]*href="#"[^>]*>\s*(<i[^>]*>\s*<\/i>)?\s*<\/a>/gi, '')
  )
}

/** The student's response, read-only, as the attempt's control showed it. */
export function Response({
  response,
  courseId,
}: {
  response: QuizResponse
  courseId: number | null
}) {
  const { t } = useTranslation()
  const empty = t('quiz.review.empty')
  switch (response.kind) {
    case 'oneChoice':
    case 'severalChoices':
      return (
        <View style={styles.list}>
          {(response.choices ?? []).map((choice, i) => (
            <View key={i} style={[styles.choice, choice.selected && styles.chosen]}>
              <Icon
                name={
                  response.kind === 'oneChoice'
                    ? choice.selected
                      ? 'radioButtonChecked'
                      : 'radioButtonUnchecked'
                    : choice.selected
                      ? 'checkBox'
                      : 'checkBoxOutlineBlank'
                }
                color={choice.selected ? color.primary : color.onSurfaceVariant}
              />
              <View style={styles.flex}>
                <View style={styles.option}>
                  {choice.label ? (
                    <Text style={[type.bodyL, styles.muted]}>{choice.label}</Text>
                  ) : null}
                  <View style={styles.flex}>
                    <HtmlContent html={choice.html} lines={null} courseId={courseId} />
                  </View>
                </View>
                {choice.selected ? (
                  <Text style={[type.labelM, styles.muted]}>{t('quiz.review.yourAnswer')}</Text>
                ) : null}
              </View>
              {choice.correct !== null ? <Verdict correct={choice.correct} /> : null}
            </View>
          ))}
        </View>
      )
    case 'text':
      return (
        <View style={styles.answer}>
          <Text style={[type.labelM, styles.muted]}>{t('quiz.review.yourAnswer')}</Text>
          <Text selectable style={[type.bodyL, styles.ink]}>
            {[response.text, response.unit].filter(Boolean).join(' ') || empty}
          </Text>
        </View>
      )
    case 'essay':
      return (
        <View style={styles.answer}>
          <Text style={[type.labelM, styles.muted]}>{t('quiz.review.yourAnswer')}</Text>
          {response.essayHtml ? (
            <HtmlContent html={response.essayHtml} lines={null} courseId={courseId} />
          ) : (
            <Text style={[type.bodyL, styles.ink]}>{empty}</Text>
          )}
        </View>
      )
    case 'matching':
      return (
        <View style={styles.list}>
          {(response.matches ?? []).map((match, i) => (
            <View key={i} style={styles.choice}>
              <View style={styles.flex}>
                <HtmlContent html={match.stemHtml} lines={null} courseId={courseId} />
                <Text style={[type.bodyL, styles.strong]}>{match.chosen ?? empty}</Text>
              </View>
              {match.correct !== null ? <Verdict correct={match.correct} /> : null}
            </View>
          ))}
        </View>
      )
    case 'ordering':
      return (
        <View style={styles.list}>
          {(response.order ?? []).map((item, i) => (
            <View key={i} style={styles.choice}>
              <Text style={[type.bodyL, styles.muted]}>{`${i + 1}.`}</Text>
              <View style={styles.flex}>
                <HtmlContent html={item} lines={null} courseId={courseId} />
              </View>
            </View>
          ))}
        </View>
      )
    case 'html':
      return response.html ? (
        <HtmlContent html={frozen(response.html, empty)} lines={null} courseId={courseId} />
      ) : null
    default:
      return null
  }
}

function Verdict({ correct }: { correct: boolean }) {
  const { t } = useTranslation()
  const tint = correct ? color.success : color.error
  return (
    <View style={styles.verdict}>
      <Icon name={correct ? 'check' : 'close'} size={18} color={tint} />
      <Text style={[type.labelM, { color: tint }]}>
        {t(correct ? 'quiz.state.correct' : 'quiz.state.incorrect')}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: 2, borderRadius: radius.lg, overflow: 'hidden' },
  choice: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.xs,
    backgroundColor: color.surfaceContainerHigh,
  },
  chosen: { backgroundColor: color.surfaceContainerHighest },
  option: { flexDirection: 'row', gap: space.sm },
  answer: {
    gap: 2,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceContainerHigh,
  },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  strong: { color: color.onSurface, fontFamily: 'RobotoFlex-SemiBold' },
  muted: { color: color.onSurfaceVariant },
})
