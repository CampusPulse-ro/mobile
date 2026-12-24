import { usePathname } from 'expo-router'
import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui'
import { forwardRef, startTransition, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View, type GestureResponderEvent } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'

import { useServerSync } from '@/campusVirtual/useServerSync'
import { useLiveBarHeight, useSnackbarOffset } from '@/components/Snackbar'
import { useConnected } from '@/courses/api'
import { useUnread } from '@/messages/api'
import { NavBar, NavItem, type NavItemProps } from '@/tabs/NavBar'
import { emitReselect } from '@/tabs/reselect'
import { TabScreen } from '@/tabs/TabScreen'
import { tabTransition } from '@/tabs/transition'

type Tab = 'index' | 'week' | 'deadlines' | 'courses' | 'messages'

/**
 * Week renders in the background this long after the tabs mount (a transition, so it never holds
 * up a touch), so its first visit is as quick as the next ones: on the Galaxy S10+ the first visit
 * was blank for about 0.7 s and Today → Week fell back to a plain switch.
 */
const PRELOAD_WEEK_AFTER = 1500

/** The nav bar's own height (`NavBar`'s minimum), above the system navigation bar. */
const NAV_BAR_HEIGHT = 80
const tabOf = (path: string): Tab =>
  path.startsWith('/week')
    ? 'week'
    : path.startsWith('/deadlines')
      ? 'deadlines'
      : path.startsWith('/courses')
        ? 'courses'
        : path.startsWith('/messages')
          ? 'messages'
          : 'index'

/**
 * The app's destinations on expo-router's headless tabs with D's own navigation bar: a tab mounts
 * on its first visit (Week a moment after the app opens) and then stays mounted (laid out and
 * hidden), so it keeps its scroll position and the shell can animate between tabs. Switching is a fade-through, except Today ↔ Week, where
 * the day becomes its column in the week (Sebastian's note 1). Profile is the avatar in each tab's
 * app bar. Signed in from here on, so it also hands a Campus Virtual token already on the phone to
 * the server (`useServerSync`).
 */
export default function TabsLayout() {
  const { t } = useTranslation()
  const pathname = usePathname()
  const current = tabOf(pathname)
  useServerSync()
  // Snackbars sit above the nav bar (its height without the system bar's, which the host adds).
  useSnackbarOffset(NAV_BAR_HEIGHT)
  const live = useLiveBarHeight()
  const { connected } = useConnected()
  const unread = useUnread({ enabled: connected }).data?.messages
  const count = 5
  const position = (index: number) => t('nav.position', { index, count })
  const [preloadWeek, setPreloadWeek] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => startTransition(() => setPreloadWeek(true)), PRELOAD_WEEK_AFTER)
    return () => clearTimeout(id)
  }, [])
  return (
    <Tabs style={styles.root}>
      <View style={[styles.slot, { marginBottom: live }]}>
        <TabSlot
          detachInactiveScreens={false}
          renderFn={(descriptor, { isFocused, loaded }) =>
            loaded || isFocused || (preloadWeek && descriptor.route.name === 'week') ? (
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
            <Trigger
              current={current}
              target="index"
              label={t('nav.today')}
              icon="today"
              selectedIcon="todayFill"
              a11yPosition={position(1)}
            />
          </TabTrigger>
          <TabTrigger name="week" href="/week" asChild>
            <Trigger
              current={current}
              target="week"
              label={t('nav.week')}
              icon="calendarViewWeek"
              selectedIcon="calendarViewWeekFill"
              a11yPosition={position(2)}
            />
          </TabTrigger>
          <TabTrigger name="deadlines" href="/deadlines" asChild>
            <Trigger
              current={current}
              target="deadlines"
              label={t('nav.deadlines')}
              icon="assignment"
              selectedIcon="assignmentFill"
              a11yPosition={position(3)}
            />
          </TabTrigger>
          <TabTrigger name="courses" href="/courses" asChild>
            <Trigger
              current={current}
              target="courses"
              label={t('nav.courses')}
              icon="menuBook"
              selectedIcon="menuBookFill"
              a11yPosition={position(4)}
            />
          </TabTrigger>
          <TabTrigger name="messages" href="/messages" asChild>
            <Trigger
              current={current}
              target="messages"
              label={t('nav.messages')}
              icon="chat"
              selectedIcon="chatFill"
              badge={connected ? unread : undefined}
              badgeLabel={unread ? t('msg.unreadCount', { count: unread }) : undefined}
              a11yPosition={position(5)}
            />
          </TabTrigger>
        </NavBar>
      </TabList>
    </Tabs>
  )
}

/** A nav item that measures Today's pieces before a Today ↔ Week switch, then switches. */
const Trigger = forwardRef<
  View,
  TabTriggerSlotProps & NavItemProps & { current: Tab; target: Tab }
>(function Trigger({ current, target, onPress, ...props }, ref) {
  const reduced = useReducedMotion()
  const press = async (e: GestureResponderEvent) => {
    // Tapped again while shown: back to the top (the tab's own screen does it).
    if (current === target) {
      emitReselect(target)
      return
    }
    const pair =
      (current === 'index' && target === 'week') || (current === 'week' && target === 'index')
    if (pair && !reduced && !tabTransition.get()) {
      await tabTransition.start(current, target)
    }
    onPress?.(e)
  }
  return <NavItem ref={ref} {...props} onPress={(e) => void press(e)} />
})

const styles = StyleSheet.create({
  root: { flex: 1 },
  slot: { flex: 1 },
})
