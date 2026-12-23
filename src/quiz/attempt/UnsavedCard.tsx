import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { useSecure } from '@/components/secure'
import { Text } from '@/components/Text'
import { color, radius, space, type } from '@/theme'

import type { SaidAnswer } from './kept'

/**
 * The answers that may not have got into an attempt before it ended: which questions, and what the
 * student wrote, to read and to copy (not in a secure window). Kept on the phone until they remove
 * them (`onRemove`).
 */
export function UnsavedCard({
  answers,
  onRemove,
}: {
  answers: SaidAnswer[]
  onRemove?: () => void
}) {
  const { t } = useTranslation()
  const secure = useSecure()
  return (
    <View style={styles.card}>
      <View style={styles.line}>
        <Icon name="warning" size={20} color={color.live} />
        <Text style={[type.titleS, styles.ink, styles.flex]} accessibilityRole="header">
          {t('quiz.unsaved.title')}
        </Text>
      </View>
      <Text style={[type.bodyM, styles.muted]}>{t('quiz.unsaved.about')}</Text>
      {answers.map((one) => (
        <View key={one.slot} style={styles.answer}>
          <Text style={[type.labelM, styles.muted]}>
            {one.number
              ? t('quiz.question', { number: one.number })
              : t('quiz.unsaved.someQuestion')}
          </Text>
          {one.text === null ? null : (
            <Text style={[type.bodyM, styles.ink]} selectable={!secure}>
              {one.text || t('quiz.unsaved.blank')}
            </Text>
          )}
          {one.files ? (
            <Text style={[type.bodyM, styles.ink]}>
              {t('quiz.unsaved.files', { count: one.files.length, names: one.files.join(', ') })}
            </Text>
          ) : null}
        </View>
      ))}
      {onRemove ? (
        <View style={styles.remove}>
          <Button label={t('quiz.unsaved.remove')} variant="text" size="sm" onPress={onRemove} />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  answer: { gap: space.xs },
  remove: { alignItems: 'flex-start' },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
