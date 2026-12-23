import AsyncStorage from '@react-native-async-storage/async-storage'
import { useTranslation } from 'react-i18next'

import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { useTurnOn } from '@/push/permission'

const REFUSED = 'campuspulse.notifyLater'
/** Whether the student hasn't said Not now to the card yet (on this phone). */
export const mayAsk = () =>
  AsyncStorage.getItem(REFUSED).then(
    (said) => said === null,
    () => false,
  )
export const neverAsk = () => void AsyncStorage.setItem(REFUSED, '1').catch(() => undefined)

/**
 * Asks for notifications where they pay off (`mobile-d/05` §5.4), never on launch: only its button
 * brings Android's question up. Once Android won't ask any more, it leads to its settings. Nothing
 * while they are on.
 */
export function TurnOnCard({ why, onLater }: { why: string; onLater?: () => void }) {
  const { t } = useTranslation()
  const { permission, turnOn, busy } = useTurnOn()
  if (permission === undefined || permission === 'granted') return null
  const blocked = permission === 'blocked'
  return (
    <Banner
      tone="info"
      icon="notifications"
      title={blocked ? t('notif.off') : undefined}
      action={
        <>
          {onLater ? <Button label={t('notif.later')} variant="text" onPress={onLater} /> : null}
          <Button
            label={blocked ? t('profile.reminders.openSettings') : t('notif.turnOn')}
            variant="text"
            loading={busy}
            onPress={turnOn}
          />
        </>
      }
    >
      {why}
    </Banner>
  )
}
