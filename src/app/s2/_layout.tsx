import { usePathname } from 'expo-router'
import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui'
import { forwardRef, useEffect, useState, type ReactNode } from 'react'
import { StyleSheet, View, type GestureResponderEvent } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { fade, springs } from '@/design/motion'
import { classesAround, campusNow } from '@/spike/fixtures'
import { CellFlights } from '@/tabs/CellFlights'
import { NavBar, NavItem, type NavItemProps } from '@/tabs/NavBar'
import { designOptions } from '@/spike/designOptions'
import { tabTransition } from '@/tabs/transition'
import { classesOn } from '@/shared/timetable/model'

const TABS = ['index', 'week', 'deadlines', 'courses'] as const
const routeOf = (path: string) =>
  path.endsWith('/week')
    ? 'week'
    : path.endsWith('/deadlines')
      ? 'deadlines'
      : path.endsWith('/courses')
        ? 'courses'
        : 'index'

/**
 * S2: expo-router's headless tabs with our nav bar and a transition coordinator. Tabs mount on
 * their first visit and stay mounted (laid out, hidden), so Week can be measured for the Today ↔
 * Week transition and each tab keeps its scroll position. Other switches fade through (M3).
 */
export default function S2Tabs() {
  const pathname = usePathname()
  const current = routeOf(pathname)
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
        <CellFlights />
      </View>
      <TabList asChild>
        <NavBar>
          <TabTrigger name="index" href="/s2" asChild>
            <Trigger
              current={current}
              target="index"
              label="Today"
              icon="today"
              selectedIcon="todayFill"
              position={{ index: 1, count: 4 }}
            />
          </TabTrigger>
          <TabTrigger name="week" href="/s2/week" asChild>
            <Trigger
              current={current}
              target="week"
              label="Week"
              icon="calendarViewWeek"
              selectedIcon="calendarViewWeekFill"
              position={{ index: 2, count: 4 }}
            />
          </TabTrigger>
          <TabTrigger name="deadlines" href="/s2/deadlines" asChild>
            <Trigger
              current={current}
              target="deadlines"
              label="Deadlines"
              icon="assignment"
              selectedIcon="assignmentFill"
              position={{ index: 3, count: 4 }}
            />
          </TabTrigger>
          <TabTrigger name="courses" href="/s2/courses" asChild>
            <Trigger
              current={current}
              target="courses"
              label="Courses"
              icon="menuBook"
              selectedIcon="menuBookFill"
              position={{ index: 4, count: 4 }}
            />
          </TabTrigger>
        </NavBar>
      </TabList>
    </Tabs>
  )
}

/** A nav item that starts the Today ↔ Week transition before the switch, when it applies. */
const Trigger = forwardRef<
  View,
  TabTriggerSlotProps &
    Omit<NavItemProps, 'a11yPosition'> & { current: string; target: (typeof TABS)[number] }
>(function Trigger({ current, target, onPress, ...props }, ref) {
  const reduced = useReducedMotion()
  const press = async (e: GestureResponderEvent) => {
    const pair =
      (current === 'index' && target === 'week') || (current === 'week' && target === 'index')
    if (pair && !reduced && !tabTransition.get()) {
      const now = campusNow()
      const keys = classesOn(classesAround(now.date, 0, 0), now.date).map((c) => c.key)
      await tabTransition.start(current, target, designOptions.transition, keys)
    }
    onPress?.(e)
  }
  return (
    <NavItem
      ref={ref}
      {...props}
      a11yPosition={`tab, ${props.position.index} of ${props.position.count}`}
      onPress={(e) => void press(e)}
    />
  )
})

/**
 * One tab, kept mounted after its first visit. Fade-through by default (out `effectsFast`; in
 * `effectsDefault` + scale 0.96 → 1 `spatialDefault`); during Today ↔ Week, Week shows at once and
 * runs its own reveal (or fold), Today fades.
 */
function TabScreen({
  name,
  focused,
  children,
}: {
  name: string
  focused: boolean
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  const opacity = useSharedValue(focused ? 1 : 0)
  const scale = useSharedValue(1)
  const [shown, setShown] = useState(focused)

  useEffect(() => {
    const t = tabTransition.get()
    const special = t != null && !reduced && (t.to === name || t.from === name)
    if (focused) {
      setShown(true)
      if (special && name === 'week') {
        opacity.value = 1
        scale.value = 1
      } else if (special && name === 'index') {
        scale.value = 1
        opacity.value = withDelay(160, withSpring(1, springs.effectsDefault))
      } else if (reduced) {
        scale.value = 1
        opacity.value = withTiming(1, fade)
      } else {
        opacity.value = 0
        scale.value = 0.96
        opacity.value = withSpring(1, springs.effectsDefault)
        scale.value = withSpring(1, springs.spatialDefault)
      }
    } else if (special && name === 'week') {
      // Week folds itself into today's column; it goes once Today is in.
      opacity.value = withDelay(380, withSpring(0, springs.effectsFast))
    } else {
      opacity.value = reduced ? withTiming(0, fade) : withSpring(0, springs.effectsFast)
    }
  }, [focused, name, reduced, opacity, scale])

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }))
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, style, !shown && !focused && styles.parked]}
      pointerEvents={focused ? 'auto' : 'none'}
      importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!focused}
    >
      {children}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  slot: { flex: 1 },
  parked: { opacity: 0 },
})
