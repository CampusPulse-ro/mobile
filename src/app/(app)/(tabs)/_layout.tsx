import { TabList, Tabs, TabSlot, TabTrigger } from 'expo-router/ui'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { useServerSync } from '@/campusVirtual/useServerSync'
import { NavBar, NavItem } from '@/tabs/NavBar'
import { TabScreen } from '@/tabs/TabScreen'

/**
 * The app's destinations on expo-router's headless tabs with D's own navigation bar (not
 * Android's bottom navigation): a tab mounts on its first visit and then stays mounted, laid out
 * and hidden, so it keeps its scroll position and the shell can animate between tabs. Profile is
 * the avatar in each tab's app bar. Signed in from here on, so it also hands a Campus Virtual token
 * already on the phone to the server (`useServerSync`).
 */
export default function TabsLayout() {
  const { t } = useTranslation()
  useServerSync()
  const count = 3
  const position = (index: number) => t('nav.position', { index, count })
  return (
    <Tabs style={styles.root}>
      <View style={styles.slot}>
        <TabSlot
          detachInactiveScreens={false}
          renderFn={(descriptor, { isFocused, loaded }) =>
            loaded || isFocused ? (
              <TabScreen
                key={descriptor.route.key}
                name={descriptor.route.name}
                focused={isFocused}
              >
                {descriptor.render()}
              </TabScreen>
            ) : null
          }
        />
      </View>
      <TabList asChild>
        <NavBar>
          <TabTrigger name="index" href="/" asChild>
            <NavItem
              label={t('nav.today')}
              icon="today"
              selectedIcon="todayFill"
              a11yPosition={position(1)}
            />
          </TabTrigger>
          <TabTrigger name="week" href="/week" asChild>
            <NavItem
              label={t('nav.week')}
              icon="calendarViewWeek"
              selectedIcon="calendarViewWeekFill"
              a11yPosition={position(2)}
            />
          </TabTrigger>
          <TabTrigger name="deadlines" href="/deadlines" asChild>
            <NavItem
              label={t('nav.deadlines')}
              icon="assignment"
              selectedIcon="assignmentFill"
              a11yPosition={position(3)}
            />
          </TabTrigger>
        </NavBar>
      </TabList>
    </Tabs>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  slot: { flex: 1 },
})
