import { useEffect, useMemo } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ShapeBadge, SubjectAvatar } from '@/components/Shape'
import { classesOn, shortOf, timeRange } from '@/shared/timetable/model'
import { designOptions } from '@/spike/designOptions'
import { campusNow, classesAround, looks } from '@/spike/fixtures'
import { tabTransition } from '@/tabs/transition'
import { color, radius, type } from '@/theme'

/** S2's Today: the day's classes as rows (each registered, for the cells variant). */
export default function S2Today() {
  const insets = useSafeAreaInsets()
  const now = useMemo(campusNow, [])
  const today = useMemo(() => classesOn(classesAround(now.date, 0, 0), now.date), [now.date])
  useEffect(() => {
    tabTransition.setToday(now.date)
    return () => tabTransition.setToday(null)
  }, [now.date])

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + 56, paddingBottom: 24 }}
    >
      <View style={styles.header}>
        <Text style={[type.headlineM, styles.ink]} accessibilityRole="header">
          {'Tuesday 8 December'}
        </Text>
        <Text style={[type.bodyL, styles.muted]}>{'Today, week 11 of 14'}</Text>
      </View>
      <View style={styles.card}>
        <View style={styles.cardText}>
          <Text style={[type.titleM, styles.live]}>{'● In class now'}</Text>
          <Text style={[type.displayS, styles.ink]}>{'B528A'}</Text>
        </View>
        <ShapeBadge shape="cookie9" size={88} fill={color.liveQuiet}>
          <Text style={[type.headlineM, { color: color.onLiveQuiet }]}>{'78'}</Text>
        </ShapeBadge>
      </View>
      <View style={styles.sectionHead}>
        <Text style={[type.labelL, styles.primary]}>{"Today's classes"}</Text>
        <Pressable
          onPress={() => {
            designOptions.transition =
              designOptions.transition === 'calendar' ? 'cells' : 'calendar'
          }}
        >
          <Text style={[type.labelL, styles.muted]}>{`variant: tap to switch`}</Text>
        </Pressable>
      </View>
      <View
        style={styles.list}
        ref={(v) => tabTransition.register('today:list', v)}
        collapsable={false}
      >
        {today.map((c, i) => (
          <View
            key={c.key}
            ref={(v) => tabTransition.register(`today:row:${c.key}`, v)}
            collapsable={false}
            style={[styles.row, i === 0 && styles.first, i === today.length - 1 && styles.last]}
          >
            <SubjectAvatar
              short={shortOf(c.o)}
              tone={looks.get(shortOf(c.o))?.tone ?? 4}
              shape={looks.get(shortOf(c.o))?.shape ?? 'cookie9'}
            />
            <View style={styles.rowText}>
              <Text style={[type.bodyL, styles.ink]} numberOfLines={1}>
                {c.o.subject}
              </Text>
              <Text style={[type.bodyM, styles.muted]}>{`${timeRange(c)} · ${c.o.room}`}</Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  header: { paddingHorizontal: 16, paddingBottom: 16 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  primary: { color: color.primary },
  live: { color: color.live },
  card: {
    marginHorizontal: 16,
    padding: 20,
    borderRadius: radius.xlInc,
    backgroundColor: color.surfaceContainer,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardText: { gap: 8 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 8,
  },
  list: { marginHorizontal: 16, gap: 2 },
  row: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'center',
    padding: 16,
    backgroundColor: color.surfaceContainer,
    borderRadius: radius.xs,
  },
  first: { borderTopLeftRadius: radius.lgInc, borderTopRightRadius: radius.lgInc },
  last: { borderBottomLeftRadius: radius.lgInc, borderBottomRightRadius: radius.lgInc },
  rowText: { flex: 1 },
})
