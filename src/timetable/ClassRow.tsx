import { memo, useRef } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useTranslation } from 'react-i18next'

import { Icon } from '@/components/Icon'
import { usePress } from '@/components/press'
import { SubjectAvatar } from '@/components/Shape'
import { hhmm } from '@/shared/timetable/dates'
import {
  classKind,
  KIND_ICON,
  phaseOf,
  shortOf,
  type Cls,
  type Now,
  type SubjectLook,
} from '@/shared/timetable/model'
import { color, radius, type } from '@/theme'

import { useClassLabel, useTimetableText } from './hooks'

/**
 * One class as a list row (the web's `ClassRow`): the subject's shape, its name, kind and room;
 * the times trailing ("Now" on the live role while it runs). Past classes go quiet. One TalkBack
 * element with the whole class.
 */
export const ClassRow = memo(function ClassRow({
  c,
  now,
  look,
  onOpen,
  register,
  first = false,
  last = false,
}: {
  c: Cls
  now: Now
  look: SubjectLook | undefined
  onOpen: (c: Cls, view: View | null) => void
  /** Registers the row's view (Today → Week's cells variant). */
  register?: (key: string, view: View | null) => void
  first?: boolean
  last?: boolean
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const label = useClassLabel()
  const ref = useRef<View>(null)
  const press = usePress()
  const phase = phaseOf(c, now)
  const past = phase === 'past'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label(c, now)}
      onPress={() => onOpen(c, ref.current)}
      {...press.handlers}
    >
      <View
        ref={(view) => {
          ref.current = view
          register?.(c.key, view)
        }}
        collapsable={false}
        style={[
          styles.row,
          { backgroundColor: past ? color.surfaceContainerLow : color.surfaceContainer },
          first && styles.first,
          last && styles.last,
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, styles.layer, press.layer]} />
        <SubjectAvatar
          short={shortOf(c.o)}
          tone={look?.tone ?? 4}
          shape={look?.shape ?? 'circle'}
          past={past}
        />
        <View style={styles.body}>
          <Text
            numberOfLines={2}
            style={[type.bodyL, { color: past ? color.onSurfaceVariant : color.onSurface }]}
          >
            {c.o.subject}
          </Text>
          <View style={styles.kind}>
            <Icon name={KIND_ICON[classKind(c)]} size={16} color={color.onSurfaceVariant} />
            <Text numberOfLines={1} style={[type.bodyM, styles.muted]}>
              {c.o.room
                ? t('timetable.kindInRoom', { kind: text.kinds(c.o.kinds), room: c.o.room })
                : text.kinds(c.o.kinds)}
            </Text>
          </View>
        </View>
        <View style={styles.trail}>
          {phase === 'now' ? (
            <View style={styles.now}>
              <Text style={[type.labelM, styles.nowText]} maxFontSizeMultiplier={1.5}>
                {t('timetable.now')}
              </Text>
            </View>
          ) : (
            <Text style={[type.titleM, { color: past ? color.onSurfaceVariant : color.onSurface }]}>
              {hhmm(c.start)}
            </Text>
          )}
          <Text style={[type.bodyS, styles.muted]}>
            {phase === 'now' ? t('timetable.until', { time: hhmm(c.end) }) : hhmm(c.end)}
          </Text>
        </View>
      </View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 72,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.xs,
    overflow: 'hidden',
  },
  first: { borderTopLeftRadius: radius.lgInc, borderTopRightRadius: radius.lgInc },
  last: { borderBottomLeftRadius: radius.lgInc, borderBottomRightRadius: radius.lgInc },
  layer: { backgroundColor: color.onSurface },
  body: { flex: 1, minWidth: 0, gap: 2 },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  muted: { color: color.onSurfaceVariant, flexShrink: 1 },
  trail: { alignItems: 'flex-end', gap: 2 },
  now: {
    backgroundColor: color.liveQuiet,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    minHeight: 24,
    justifyContent: 'center',
  },
  nowText: { color: color.onLiveQuiet, fontFamily: 'RobotoFlex-Bold' },
})
