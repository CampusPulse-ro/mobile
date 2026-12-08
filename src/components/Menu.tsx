import { useRef, useState } from 'react'
import {
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutRectangle,
} from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { color, radius, shadow, space, type } from '@/theme'

import { IconButton } from './Button'
import { Icon, type IconName } from './Icon'
import { usePress } from './press'
import { Text } from './Text'

export interface MenuItem {
  /** Leading icon; a choice list marks the current one with `check` and leaves the rest blank. */
  icon?: IconName
  label: string
  onPress: () => void
  disabled?: boolean
}

const WIDTH = 240

/**
 * An overflow menu (the web's `cp-menu`): an icon button that opens a list of actions under
 * itself (`above`: over it, from a bottom toolbar), aligned to its end edge. Back, a tap outside or
 * a choice closes it; the choice runs once it has closed.
 */
export function MenuButton({
  icon = 'moreVert',
  label,
  items,
  tint,
  above = false,
}: {
  icon?: IconName
  label: string
  items: MenuItem[]
  tint?: string
  above?: boolean
}) {
  const anchor = useRef<View>(null)
  const [at, setAt] = useState<LayoutRectangle | null>(null)
  const screen = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const open = () =>
    anchor.current?.measureInWindow((x, y, width, height) => setAt({ x, y, width, height }))
  const close = () => setAt(null)
  const choose = (item: MenuItem) => {
    close()
    // After the menu has gone: a choice may open a sheet or another app.
    setTimeout(item.onPress, 0)
  }
  const height = items.length * 48 + space.sm * 2
  const top = !at
    ? 0
    : above
      ? Math.max(insets.top + space.sm, at.y - height - space.xs)
      : Math.min(
          screen.height - insets.bottom - height - space.sm,
          Math.max(insets.top + space.sm, at.y + at.height - space.xs),
        )
  const left = at
    ? Math.min(screen.width - WIDTH - space.sm, Math.max(space.sm, at.x + at.width - WIDTH))
    : 0
  return (
    <View ref={anchor} collapsable={false}>
      <IconButton icon={icon} label={label} onPress={open} tint={tint} />
      <Modal
        visible={at !== null}
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />
        {at ? (
          <Animated.View
            entering={FadeIn.duration(120)}
            exiting={FadeOut.duration(90)}
            style={[styles.menu, { top, left }]}
            accessibilityRole="menu"
          >
            {items.map((item) => (
              <Row key={item.label} item={item} onChoose={() => choose(item)} />
            ))}
          </Animated.View>
        ) : null}
      </Modal>
    </View>
  )
}

function Row({ item, onChoose }: { item: MenuItem; onChoose: () => void }) {
  const press = usePress()
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityState={{ disabled: item.disabled }}
      disabled={item.disabled}
      onPress={onChoose}
      style={[styles.item, item.disabled && styles.disabled]}
      {...press.handlers}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.layer, press.layer]} />
      {item.icon ? (
        <Icon name={item.icon} color={color.onSurfaceVariant} />
      ) : (
        <View style={styles.blank} />
      )}
      <Text style={[type.labelL, styles.label]} numberOfLines={2}>
        {item.label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    width: WIDTH,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceContainer,
    boxShadow: shadow.elevation2,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingLeft: 12,
    paddingRight: space.lg,
  },
  layer: { backgroundColor: color.onSurface },
  label: { flex: 1, color: color.onSurface },
  disabled: { opacity: 0.38 },
  blank: { width: 24 },
})
