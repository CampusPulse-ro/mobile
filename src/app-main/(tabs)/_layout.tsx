import { NativeTabs } from 'expo-router/unstable-native-tabs'
import { useTranslation } from 'react-i18next'

import { useServerSync } from '@/campusVirtual/useServerSync'
import { color } from '@/design/legacy'

/**
 * Native tab bars: UITabBar on iOS, Material bottom navigation on Android. Signed in from here on,
 * so it also hands a Campus Virtual token already on the phone to the server (`useServerSync`).
 */
export default function TabsLayout() {
  const { t } = useTranslation()
  useServerSync()

  return (
    <NativeTabs
      backgroundColor={color.raised}
      indicatorColor={color.sunken}
      labelStyle={{ selected: { color: color.ink } }}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t('tabs.today')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'sun.max', selected: 'sun.max.fill' }} md="sunny" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="timetable">
        <NativeTabs.Trigger.Label>{t('tabs.timetable')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>{t('tabs.profile')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }}
          md="account_circle"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
