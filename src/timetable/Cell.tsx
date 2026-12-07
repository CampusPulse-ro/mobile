import { memo, useRef } from 'react'
import { Platform, Pressable, StyleSheet, Text, View, type DimensionValue } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated'

import { Icon } from '@/components/Icon'
import { springs } from '@/design/motion'
import { mix } from '@/design/mix'
import { hhmm } from '@/shared/timetable/dates'
import { classKind, KIND_ICON, shortOf, type Cls, type Phase } from '@/shared/timetable/model'
import { color, shadow } from '@/theme'

import { cellKind, cellLook, type CellVariant } from './cells'

export interface CellProps {
  c: Cls
  tone: number
  phase: Phase
  /** How far into the class now is (0 to 1), for the one on now. */
  elapsed: number
  top: number
  height: number
  lane: { lane: number; lanes: number }
  variant: CellVariant
  /** Hidden while it is up in the class sheet as its header (the flight lands back here). */
  lifted?: boolean
  kindShort: string
  noRoom: string
  label: string
  onPress?: (c: Cls, view: View | null) => void
  /** Registers the cell's view (for flights that land on it). */
  register?: (key: string, view: View | null) => void
  /** Drawn without its shadow and sheen (spike S8's fallback). */
  lite?: boolean
}

const RADIUS = 9

/**
 * A calendar cell (the web's `Cell`, phone layout): a course raised (its subject's container, a
 * sheen, a shadow), a lab, seminar or project flat and tonal; an edge in the subject's colour;
 * each kind's mark. One TalkBack element with the whole class in one sentence.
 */
export const Cell = memo(function Cell({
  c,
  tone,
  phase,
  elapsed,
  top,
  height,
  lane,
  variant,
  lifted = false,
  kindShort,
  noRoom,
  label,
  onPress,
  register,
  lite = false,
}: CellProps) {
  const reduced = useReducedMotion()
  const pressed = useSharedValue(0)
  const look = cellLook(tone, phase === 'past', variant)
  const course = cellKind(c) === 'course'
  const gap = lane.lanes > 1 ? 2 : 0
  const left: DimensionValue = `${(lane.lane / lane.lanes) * 100}%`
  const width: DimensionValue = `${100 / lane.lanes}%`
  const narrow = lane.lanes > 1
  const now = phase === 'now'
  const ref = useRef<View>(null)

  const press = useAnimatedStyle(() => ({
    borderRadius: variant === 'plus' ? RADIUS - 3 * pressed.get() : RADIUS,
    transform: [{ scale: 1 - 0.02 * pressed.get() }],
  }))

  return (
    <Pressable
      ref={(v) => {
        ref.current = v
        register?.(c.key, v)
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onPress?.(c, ref.current)}
      onPressIn={() => {
        pressed.set(reduced ? 1 : withSpring(1, springs.spatialFast))
      }}
      onPressOut={() => {
        pressed.set(reduced ? 0 : withSpring(0, springs.spatialFast))
      }}
      style={[
        styles.slot,
        {
          top,
          height,
          left,
          width,
          paddingLeft: lane.lane ? gap / 2 : 0,
          paddingRight: lane.lane < lane.lanes - 1 ? gap / 2 : 0,
          opacity: lifted ? 0 : 1,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.cell,
          press,
          course && !lite
            ? {
                backgroundColor: look.fill,
                ...(ANDROID
                  ? {
                      boxShadow: `inset 0 0 0 1px ${look.edge}, inset 0 1px 0 ${look.sheen}`,
                      elevation: 4,
                      shadowColor: '#000000',
                    }
                  : {
                      boxShadow: `inset 0 0 0 1px ${look.edge}, inset 0 1px 0 ${look.sheen}, ${shadow.elevation2}`,
                    }),
              }
            : course
              ? { backgroundColor: look.fill, borderWidth: 1, borderColor: look.edge }
              : { backgroundColor: look.tint, boxShadow: `inset 0 0 0 1px ${look.edge}` },
          now && styles.now,
        ]}
      >
        {course && !lite && phase !== 'past' ? <Sheen color={look.ink} /> : null}
        {now && variant === 'plus' ? (
          <View
            style={[
              styles.elapsed,
              {
                height: `${Math.round(elapsed * 100)}%`,
                borderColor: mix(look.ink, 'transparent', 0.45),
              },
            ]}
          />
        ) : null}
        <View style={[styles.text, narrow && styles.textNarrow]}>
          <CellText
            c={c}
            height={height}
            narrow={narrow}
            ink={look.ink}
            kindShort={kindShort}
            room={c.o.room ?? noRoom}
          />
        </View>
      </Animated.View>
    </Pressable>
  )
})

/**
 * A raised course's shadow on Android is the view's own elevation, not the token's blurred box
 * shadow: on the Galaxy S10+ the blur took a week swipe from a median 18 ms to 25 ms a frame (S8,
 * #76), and the native shadow costs nothing measurable.
 */
const ANDROID = Platform.OS === 'android'

/**
 * A raised course's sheen: its ink at 10 % at the top, gone by 55 % of the height. Drawn with an SVG
 * gradient: React Native's `experimental_backgroundImage` crashed (LinearGradient) on Android 12 when
 * a cell's style changed, which happens every time a class ends.
 */
function Sheen({ color: ink }: { color: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={ink} stopOpacity={0.1} />
          <Stop offset="0.55" stopColor={ink} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#sheen)" />
    </Svg>
  )
}

/** What a cell says, by how much room it has (the web's compact `CellText`). */
function CellText({
  c,
  height,
  narrow,
  ink,
  kindShort,
  room,
}: {
  c: Cls
  height: number
  narrow: boolean
  ink: string
  kindShort: string
  room: string
}) {
  const short = shortOf(c.o)
  if (narrow) {
    return (
      <View style={styles.vertical}>
        <View style={styles.verticalColumn}>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
            style={[styles.verticalText, { color: ink, width: height - 8 }]}
          >
            {short}
          </Text>
        </View>
      </View>
    )
  }
  const tight = height < 40
  return (
    <>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.code, { color: ink }]}>
        {short}
        {tight ? <Text style={styles.roomInline}>{` · ${room}`}</Text> : null}
      </Text>
      {!tight ? (
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
          style={[room.length > 6 ? styles.roomSmall : styles.room, { color: ink }]}
        >
          {room}
        </Text>
      ) : null}
      {height > 84 ? (
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.kind, { color: ink }]}>
          {kindShort}
        </Text>
      ) : null}
      {!tight ? (
        <View style={styles.mark}>
          <Icon name={KIND_ICON[classKind(c)]} size={13} color={ink} />
        </View>
      ) : null}
    </>
  )
}

/** "08:00" for an hour mark. */
export const hourLabel = (h: number) => hhmm(h * 60).slice(0, 2)

const styles = StyleSheet.create({
  slot: { position: 'absolute', zIndex: 10 },
  cell: { flex: 1, borderRadius: RADIUS, overflow: 'hidden' },
  now: { outlineWidth: 2, outlineColor: color.live, outlineOffset: 1, outlineStyle: 'solid' },
  elapsed: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    backgroundColor: '#0000003d',
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },
  text: { flex: 1, paddingVertical: 4, paddingHorizontal: 6 },
  textNarrow: { padding: 2 },
  code: {
    fontFamily: 'RobotoFlexNarrow-Bold',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  roomInline: { fontFamily: 'RobotoFlexNarrow-Medium', opacity: 0.9 },
  room: {
    fontFamily: 'RobotoFlexNarrow-Medium',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.5,
    includeFontPadding: false,
  },
  roomSmall: {
    fontFamily: 'RobotoFlexNarrow-Medium',
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.5,
    includeFontPadding: false,
  },
  kind: {
    fontFamily: 'RobotoFlexNarrow-Regular',
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.5,
    opacity: 0.9,
    includeFontPadding: false,
  },
  mark: { position: 'absolute', right: 4, bottom: 4, opacity: 0.9 },
  vertical: { flex: 1, alignItems: 'center' },
  verticalColumn: { width: 16, flex: 1 },
  verticalText: {
    fontFamily: 'RobotoFlexNarrow-Bold',
    fontSize: 11,
    lineHeight: 16,
    includeFontPadding: false,
    transform: [{ rotate: '90deg' }],
    transformOrigin: 'left top',
    position: 'absolute',
    left: 16,
    top: 2,
  },
})
