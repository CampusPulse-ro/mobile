import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { color, space, type } from '@/theme'

import type { Person } from './api'
import type { Confirming } from './Confirm'

/** In the composer's place: why the student can't write here, and what they can do about it. */
export function CantWrite({
  other,
  name,
  onAsk,
}: {
  other: Person | null
  name: string
  onAsk: (what: Confirming) => void
}) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const asksContact = other !== null && !other.blocked && other.requiresContact && !other.isContact
  const why = other?.blocked
    ? t('msg.youBlocked', { name })
    : asksContact
      ? t(other.contactRequestSent ? 'msg.requestPending' : 'msg.contactsOnly', { name })
      : t('msg.cantMessage', { name })
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom + space.md }]}>
      <View style={styles.why}>
        <Icon name={other?.blocked ? 'block' : 'info'} size={20} color={color.onSurfaceVariant} />
        <Text style={[type.bodyM, styles.muted]}>{why}</Text>
      </View>
      {other?.blocked ? (
        <Button label={t('msg.unblock')} variant="tonal" onPress={() => onAsk('unblock')} />
      ) : asksContact && !other.contactRequestSent ? (
        <Button
          label={t('msg.sendRequest')}
          icon="personAdd"
          variant="tonal"
          onPress={() => onAsk('request')}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    gap: space.md,
    paddingTop: space.md,
    paddingHorizontal: space.lg,
    backgroundColor: color.surfaceContainer,
  },
  why: { flexDirection: 'row', gap: space.md },
  muted: { flex: 1, color: color.onSurfaceVariant },
})
