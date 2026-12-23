import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Text } from '@/components/Text'
import { color, radius, space, type } from '@/theme'

export interface Answered {
  key: number
  /** The question, with its number when it has one. */
  question: string
  lines: string[]
}

/** Questions with their answers in words. */
export function AnswerLines({ answers }: { answers: Answered[] }) {
  const { t } = useTranslation()
  return answers.map(({ key, question, lines }) => (
    <View key={key} style={styles.card} accessible>
      <Text style={[type.bodyM, styles.muted]}>{question}</Text>
      {lines.length > 0 ? (
        lines.map((line, i) => (
          <Text key={i} style={[type.bodyL, styles.ink]}>
            {line}
          </Text>
        ))
      ) : (
        <Text style={[type.bodyL, styles.muted]}>{t('questionnaire.review.none')}</Text>
      )}
    </View>
  ))
}

const styles = StyleSheet.create({
  card: {
    gap: space.xs,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
