import * as IntentLauncher from 'expo-intent-launcher'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Linking, Platform, StyleSheet, View } from 'react-native'

import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import type { IconName } from '@/components/Icon'
import { List, ListItem, SectionTitle } from '@/components/List'
import { Skeleton } from '@/components/Skeleton'
import { useSnackbar } from '@/components/Snackbar'
import { SwitchRow } from '@/components/Switch'
import { useConnected } from '@/courses/api'
import {
  saveNotificationSettings,
  useNotificationSettings,
  type NotificationSettings,
} from '@/notifications/api'
import { TurnOnCard } from '@/notifications/TurnOnCard'
import { radius, space } from '@/theme'

const KINDS: { key: keyof NotificationSettings; icon: IconName }[] = [
  { key: 'messages', icon: 'chat' },
  { key: 'grades', icon: 'grade' },
  { key: 'announcements', icon: 'campaign' },
  { key: 'campusVirtual', icon: 'notifications' },
  { key: 'reminders', icon: 'notificationsActive' },
]
const PACKAGE = 'ro.campuspulse.app'

/** Android's own page for the app's notifications: each kind is a channel with its sound there. */
function openAndroidSettings() {
  void IntentLauncher.startActivityAsync('android.settings.APP_NOTIFICATION_SETTINGS', {
    extra: { 'android.provider.extra.APP_PACKAGE': PACKAGE },
  }).catch(() => Linking.openSettings())
}

/**
 * Profile → Notifications (`mobile-d/05` §5.4): which kinds the API pushes to the student's phones
 * (the inbox keeps every kind), whether this phone shows them, and the way to each kind's sound and
 * importance in Android's settings. A switch saves at once and goes back when the save fails.
 */
export function NotificationsSection() {
  const { t } = useTranslation()
  const snackbar = useSnackbar()
  const { connected } = useConnected()
  const settings = useNotificationSettings()
  const [saving, setSaving] = useState(false)
  if (!connected) return null
  const toggle = async (key: keyof NotificationSettings, on: boolean) => {
    if (!settings.data) return
    setSaving(true)
    try {
      await saveNotificationSettings({ ...settings.data, [key]: on })
    } catch {
      snackbar(t('notif.settings.saveFailed'))
    }
    setSaving(false)
  }
  return (
    <View>
      <SectionTitle>{t('notif.settings.title')}</SectionTitle>
      <View style={styles.body}>
        <TurnOnCard why={t('notif.why')} />
        {settings.data ? (
          <List>
            {KINDS.map(({ key, icon }) => (
              <SwitchRow
                key={key}
                icon={icon}
                label={t(`notif.settings.${key}`)}
                supporting={t(`notif.settings.${key}Body`)}
                // `reminders` came later: on until the student turns it off.
                checked={settings.data[key] ?? true}
                disabled={saving}
                onChange={(on) => void toggle(key, on)}
              />
            ))}
            {Platform.OS === 'android' ? (
              <ListItem
                icon="settings"
                headline={t('notif.settings.sounds')}
                supporting={t('notif.settings.soundsBody')}
                chevron
                onPress={openAndroidSettings}
              />
            ) : null}
          </List>
        ) : settings.isError ? (
          <Banner
            tone="error"
            action={
              <Button
                label={t('notif.tryAgain')}
                variant="text"
                onPress={() => void settings.refetch()}
              />
            }
          >
            {t('notif.settings.loadFailed')}
          </Banner>
        ) : (
          <Skeleton style={styles.skeleton} />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  body: { gap: space.sm },
  skeleton: { height: 320, borderRadius: radius.lgInc },
})
