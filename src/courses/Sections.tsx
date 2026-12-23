import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated'

import { hasContent } from '@/activity/html'
import { Icon } from '@/components/Icon'
import { List } from '@/components/List'
import { Text } from '@/components/Text'
import { haptic } from '@/design/haptics'
import { HtmlContent } from '@/html/HtmlContent'
import { color, radius, space, type } from '@/theme'

import type { Item, Part, Section } from './api'
import { useCourseId } from './context'
import { Focusable, holdsTarget, useCourseFocus } from './focus'
import { ItemRow } from './ItemRow'

/**
 * A section of a course page: its heading (a button that folds it, "New" when it is), its summary
 * and its items, subsections nested. A long press on the heading says what the section is
 * (`onRetag`), as its ⋮ does on the web. `title` replaces the name ("Week 3, lab items").
 */
export function SectionBlock({
  section,
  items,
  title,
  moved = false,
  startOpen = true,
  onRetag,
}: {
  section: Section
  items: Item[]
  title?: string
  moved?: boolean
  startOpen?: boolean
  onRetag?: (section: Section) => void
}) {
  const { t } = useTranslation()
  const focus = useCourseFocus()
  const holds = holdsTarget(focus.target, section.id, items)
  const [open, setOpen] = useState(startOpen || holds)
  // A search result inside opens it (each new trip, even when the student had folded it).
  const [trip, setTrip] = useState(focus.trip)
  if (trip !== focus.trip) {
    setTrip(focus.trip)
    if (holds) setOpen(true)
  }
  const courseId = useCourseId()
  const summary = hasContent(section.summaryHtml)
  const name = title ?? (section.name || t('course.section.untitled', { n: section.number }))
  return (
    <Animated.View layout={LinearTransition} style={styles.section}>
      <Focusable section={section.id} corner={radius.md}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityHint={onRetag ? t('course.section.retagHint') : undefined}
          accessibilityActions={
            onRetag ? [{ name: 'retag', label: t('course.section.isA') }] : undefined
          }
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'retag') onRetag?.(section)
          }}
          onPress={() => setOpen(!open)}
          onLongPress={
            onRetag
              ? () => {
                  haptic('longPress')
                  onRetag(section)
                }
              : undefined
          }
          delayLongPress={400}
          style={({ pressed }) => [styles.heading, pressed && styles.pressed]}
        >
          <View style={open ? undefined : styles.closed}>
            <Icon name="keyboardArrowDown" color={color.onSurfaceVariant} />
          </View>
          <View style={styles.flex}>
            <Text style={[type.titleM, styles.ink]} accessibilityRole="header">
              {name}
            </Text>
            {moved || section.retagged ? (
              <Text style={[type.bodyS, styles.muted]}>
                {section.retagged
                  ? t('course.section.movedByYou')
                  : t('course.section.movedByName')}
              </Text>
            ) : null}
          </View>
          {section.isNew ? (
            <View style={styles.new}>
              <Text style={[type.labelS, styles.newText]}>{t('course.new')}</Text>
            </View>
          ) : null}
        </Pressable>
      </Focusable>
      {open ? (
        <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.body}>
          {summary && !moved ? (
            <HtmlContent
              html={section.summaryHtml}
              textStyle={type.bodyM}
              courseId={courseId}
              style={styles.summary}
            />
          ) : null}
          {items.length > 0 ? <Items items={items} /> : null}
        </Animated.View>
      ) : null}
    </Animated.View>
  )
}

/** Items in order, a subsection as a nested, smaller section. */
function Items({ items }: { items: Item[] }) {
  const runs: (Item[] | Item)[] = []
  for (const item of items) {
    if (item.subsection) runs.push(item)
    else {
      const last = runs[runs.length - 1]
      if (Array.isArray(last)) last.push(item)
      else runs.push([item])
    }
  }
  return (
    <>
      {runs.map((run, index) =>
        Array.isArray(run) ? (
          <List key={`run-${index}`}>
            {run.map((item) => (
              <Focusable key={item.cmid} cmid={item.cmid}>
                <ItemRow item={item} />
              </Focusable>
            ))}
          </List>
        ) : run.subsection ? (
          <View key={`sub-${run.cmid}`} style={styles.subsection}>
            <SectionBlock section={run.subsection} items={run.subsection.items} startOpen={false} />
          </View>
        ) : null,
      )}
    </>
  )
}

/** The parts' names. */
export function usePartLabel() {
  const { t } = useTranslation()
  return (part: Part | 'all') => t(`course.parts.${part}`)
}

const styles = StyleSheet.create({
  section: { gap: space.xs },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    paddingVertical: space.sm,
    paddingHorizontal: 4,
  },
  closed: { transform: [{ rotate: '-90deg' }] },
  pressed: { opacity: 0.7 },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  body: { gap: space.sm },
  summary: { paddingHorizontal: 4 },
  subsection: { paddingLeft: space.md },
  new: {
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: color.tertiaryContainer,
  },
  newText: { color: color.onTertiaryContainer },
})
