import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { useCanSend } from '@/campusVirtual/access'
import { Button } from '@/components/Button'
import { Icon, type IconName } from '@/components/Icon'
import { openLink } from '@/components/openLink'
import { Text } from '@/components/Text'
import { color, radius, space, type } from '@/theme'

/**
 * What the student can do with an activity: what to know first, line by line, the way in when
 * Campus Virtual takes it from here, and Open on Campus Virtual when it doesn't.
 */
export function AnswerCard({
  lines,
  action,
  cvUrl,
  children,
}: {
  lines: (string | null | false | undefined)[]
  /** What opens it here; without it, only Campus Virtual's page does. */
  action: { label: string; icon: IconName; loading?: boolean; onPress: () => void } | null
  cvUrl: string
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const online = useCanSend()
  const said = lines.filter((line): line is string => !!line)
  return (
    <View style={styles.card}>
      {said.map((line) => (
        <View key={line} style={styles.line}>
          <Icon name="info" size={20} color={color.onSurfaceVariant} />
          <Text style={[type.bodyM, styles.ink]}>{line}</Text>
        </View>
      ))}
      {children}
      {action ? (
        <Button
          label={online ? action.label : t('forum.needsConnection')}
          icon={action.icon}
          loading={action.loading}
          disabled={!online}
          onPress={action.onPress}
        />
      ) : (
        <Button
          label={t('activity.openOnCv')}
          icon="openInNew"
          variant="tonal"
          onPress={() => openLink(cvUrl)}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'flex-start',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  line: { flexDirection: 'row', gap: space.md, paddingRight: space.xl },
  ink: { color: color.onSurface },
})
