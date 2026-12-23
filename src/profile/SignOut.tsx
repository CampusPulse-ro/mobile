import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet } from 'react-native'

import { signOut } from '@/auth'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { Text } from '@/components/Text'
import { color, type } from '@/theme'

import { isAnything, isUnsent, unsentWork, type Unsent } from './unsent'

/**
 * Signing out, wherever its button is. It removes what isn't sent yet (a hand-in under way too), so
 * that is asked first, with its names. Render `question` in the screen.
 */
export function useSignOut() {
  const { t } = useTranslation()
  const [asking, setAsking] = useState(false)
  const [unsent, setUnsent] = useState<Unsent>({
    handIns: [],
    answers: [],
    messages: 0,
    drafts: 0,
    quizzes: [],
  })
  const leave = () => {
    const now = unsentWork()
    if (!isAnything(now)) return void signOut()
    setUnsent(now)
    setAsking(true)
  }
  const lines = [
    ...unsent.quizzes.map((name) => t('auth.leaving.quiz', { name })),
    ...unsent.handIns.map((name) =>
      name === null ? t('auth.leaving.handInUnnamed') : t('auth.leaving.handIn', { name }),
    ),
    ...unsent.answers.map((name) => t('auth.leaving.answers', { name })),
    unsent.messages > 0 ? t('auth.leaving.messages', { count: unsent.messages }) : null,
    unsent.drafts > 0 ? t('auth.leaving.drafts', { count: unsent.drafts }) : null,
  ].filter((line): line is string => line !== null)
  const question = (
    <Dialog
      open={asking}
      onClose={() => setAsking(false)}
      icon="warning"
      title={t(isUnsent(unsent) ? 'auth.leaving.title' : 'auth.leaving.titleQuiz')}
      actions={
        <>
          <Button label={t('auth.leaving.stay')} variant="text" onPress={() => setAsking(false)} />
          <Button
            label={t('auth.signOut')}
            variant="textDanger"
            onPress={() => {
              setAsking(false)
              void signOut()
            }}
          />
        </>
      }
    >
      {isUnsent(unsent) ? (
        <Text style={[type.bodyM, styles.about]}>{t('auth.leaving.body')}</Text>
      ) : null}
      {lines.map((line, index) => (
        <Text key={index} style={[type.bodyM, styles.line]}>
          {`• ${line}`}
        </Text>
      ))}
    </Dialog>
  )
  return { leave, question }
}

const styles = StyleSheet.create({
  about: { color: color.onSurfaceVariant },
  line: { color: color.onSurface },
})
