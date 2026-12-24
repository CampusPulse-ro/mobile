import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { hasPicture, moodleText } from '@/activity/html'
import { IconButton } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { haptic } from '@/design/haptics'
import { springs } from '@/design/motion'
import { HtmlContent } from '@/html/HtmlContent'
import { color, radius, space, type } from '@/theme'

const GAP = 2

/** A row being dragged: which one, where it would land, how far it has moved. */
interface Drag {
  order: SharedValue<string>
  from: SharedValue<number>
  to: SharedValue<number>
  y: SharedValue<number>
  heights: SharedValue<number[]>
}

/**
 * Things to put in order (`mobile-d/05` §5.1): held and dragged, the others making room; or moved
 * with their ↑ and ↓ buttons, and with TalkBack's actions. The order shown counts as the answer, as
 * on Campus Virtual.
 */
export function Ordering({
  items,
  order,
  disabled,
  courseId,
  onChange,
}: {
  items: { key: string; html: string }[]
  order: string[]
  disabled: boolean
  courseId: number
  onChange: (order: string[]) => void
}) {
  const { t } = useTranslation()
  const drag: Drag = {
    order: useSharedValue(''),
    from: useSharedValue(-1),
    to: useSharedValue(-1),
    y: useSharedValue(0),
    heights: useSharedValue<number[]>([]),
  }
  const [heights] = useState(() => new Map<string, number>())
  const shown = order.flatMap((key) => items.find((item) => item.key === key) ?? [])
  const name = shown.map((item) => item.key).join(',')

  const move = (from: number, to: number) => {
    if (to < 0 || to >= shown.length || from === to) return
    const next = shown.map((item) => item.key)
    const [key] = next.splice(from, 1)
    next.splice(to, 0, key!)
    haptic('selection')
    onChange(next)
    AccessibilityInfo.announceForAccessibility(
      t('quiz.moved', {
        item: moodleText(shown[from]!.html),
        position: to + 1,
        count: shown.length,
      }),
    )
  }
  const measured = () => drag.heights.set(shown.map((item) => heights.get(item.key) ?? 0))

  return (
    <View style={styles.list}>
      {shown.map((item, i) => (
        <Row
          key={item.key}
          html={item.html}
          index={i}
          count={shown.length}
          name={name}
          disabled={disabled}
          courseId={courseId}
          drag={drag}
          onMove={move}
          onHeight={(height) => {
            heights.set(item.key, height)
            measured()
          }}
        />
      ))}
    </View>
  )
}

function Row({
  html,
  index,
  count,
  name,
  disabled,
  courseId,
  drag,
  onMove,
  onHeight,
}: {
  html: string
  index: number
  count: number
  /** The order drawn: a drag belongs to the order it began in. */
  name: string
  disabled: boolean
  courseId: number
  drag: Drag
  onMove: (from: number, to: number) => void
  onHeight: (height: number) => void
}) {
  const { t } = useTranslation()
  const reduced = useReducedMotion()
  const text = moodleText(html)
  const { order, from, to, y, heights } = drag

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .activateAfterLongPress(220)
    .onStart(() => {
      order.set(name)
      from.set(index)
      to.set(index)
      y.set(0)
      scheduleOnRN(haptic, 'selection')
    })
    .onUpdate((event) => {
      y.set(event.translationY)
      // It takes a neighbour's place once its middle passes the neighbour's.
      const all = heights.get()
      let target = index
      let passed = 0
      if (event.translationY > 0)
        while (target < count - 1 && event.translationY > passed + all[target + 1]! / 2) {
          target++
          passed += all[target]! + GAP
        }
      else
        while (target > 0 && -event.translationY > passed + all[target - 1]! / 2) {
          target--
          passed += all[target]! + GAP
        }
      if (target !== to.get()) {
        to.set(target)
        scheduleOnRN(haptic, 'selection')
      }
    })
    .onFinalize(() => {
      if (from.get() !== index) return
      const all = heights.get()
      const target = to.get()
      let rest = 0
      for (let i = Math.min(index, target); i <= Math.max(index, target); i++)
        if (i !== index) rest += all[i]! + GAP
      // Into its place, and only then is the list drawn in the new order.
      y.set(
        withTiming(target < index ? -rest : rest, { duration: reduced ? 0 : 120 }, () => {
          if (target !== index) scheduleOnRN(onMove, index, target)
          else from.set(-1)
        }),
      )
    })

  const moving = useAnimatedStyle(() => {
    const at = from.get()
    if (at < 0 || order.get() !== name)
      return { transform: [{ translateY: 0 }, { scale: 1 }], zIndex: 0 }
    if (at === index)
      return { transform: [{ translateY: y.get() }, { scale: reduced ? 1 : 1.02 }], zIndex: 1 }
    const target = to.get()
    const room = (heights.get()[at] ?? 0) + GAP
    const shift = index > at && index <= target ? -room : index < at && index >= target ? room : 0
    return {
      transform: [
        { translateY: reduced ? shift : withSpring(shift, springs.spatialFast) },
        { scale: 1 },
      ],
      zIndex: 0,
    }
  })

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.row, moving]}
        onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
        accessible={!disabled}
        accessibilityLabel={t('quiz.position', { item: text, position: index + 1, count })}
        accessibilityActions={
          disabled
            ? undefined
            : [
                ...(index > 0 ? [{ name: 'up', label: t('quiz.moveUp', { item: text }) }] : []),
                ...(index < count - 1
                  ? [{ name: 'down', label: t('quiz.moveDown', { item: text }) }]
                  : []),
              ]
        }
        onAccessibilityAction={(event) =>
          onMove(index, index + (event.nativeEvent.actionName === 'up' ? -1 : 1))
        }
      >
        {disabled ? null : <Icon name="dragIndicator" color={color.onSurfaceVariant} />}
        <Text style={[type.labelL, styles.muted]}>{index + 1}</Text>
        <View style={styles.flex}>
          {hasPicture(html) ? (
            <HtmlContent html={html} lines={null} courseId={courseId} />
          ) : (
            <Text style={[type.bodyL, styles.ink]}>{text}</Text>
          )}
        </View>
        {disabled ? null : (
          <View style={styles.buttons}>
            <IconButton
              icon="arrowUpward"
              label={t('quiz.moveUp', { item: text })}
              disabled={index === 0}
              onPress={() => onMove(index, index - 1)}
            />
            <IconButton
              icon="arrowDownward"
              label={t('quiz.moveDown', { item: text })}
              disabled={index === count - 1}
              onPress={() => onMove(index, index + 1)}
            />
          </View>
        )}
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  list: { gap: GAP },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 56,
    paddingLeft: space.md,
    paddingRight: space.xs,
    paddingVertical: space.xs,
    borderRadius: radius.md,
    backgroundColor: color.surfaceContainerHigh,
  },
  buttons: { flexDirection: 'row' },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
