import { useRouter } from 'expo-router'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { useCourseLook } from '@/activity/course'
import { usePress } from '@/components/press'
import { SubjectAvatar } from '@/components/Shape'
import { Text } from '@/components/Text'
import { flights, measure, useFlightHole } from '@/flight/store'
import { useFlightOrigin } from '@/flight/useFlightOrigin'
import { color, radius, space, type } from '@/theme'

import type { CourseSummary } from './api'
import type { useCourseFacts } from './facts'

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * A course in the list (the web's `CourseRow`): its subject's shape and code, its name on two
 * lines, then what it wants next (the next class, the next thing due) and "3 new" / "1 due". It
 * opens the course page with a flight from the row. `quiet`: another semester or year, no facts.
 */
export function CourseRow({
  course,
  facts,
  quiet = false,
  note,
}: {
  course: CourseSummary
  facts: ReturnType<typeof useCourseFacts>
  quiet?: boolean
  /** A second line instead of the facts ("Starts 1 March"). */
  note?: string
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const look = useCourseLook(course)
  const press = usePress()
  const ref = useRef<View>(null)
  const whenBack = useFlightOrigin()
  const key = `course-${course.id}`
  const hole = useFlightHole(key)

  const next = quiet ? null : facts.nextClass(course)
  const due = quiet ? null : facts.nextDue(course.id)
  const lines = note
    ? [note]
    : [
        next ? capitalise(t('courses.card.nextClass', { line: facts.classLine(next) })) : null,
        due ? facts.dueLine(due) : null,
      ].filter((line): line is string => line !== null)
  const chips = [
    course.newCount > 0 ? t('courses.card.new', { count: course.newCount }) : null,
    course.dueCount > 0 ? t('courses.card.due', { count: course.dueCount }) : null,
  ].filter((chip): chip is string => chip !== null)

  const open = async () => {
    const push = (flown: boolean) =>
      router.push({
        pathname: '/courses/[courseId]',
        params: { courseId: String(course.id), ...(flown ? { flown: '1' } : {}) },
      })
    const rect = await measure(ref.current)
    if (!rect) {
      push(false)
      return
    }
    flights.register(key, ref.current)
    flights.open({
      origin: { key, rect, radius: radius.xs, fill: color.surfaceContainer, whenBack },
      toFill: color.surface,
      onHandOver: () => push(true),
    })
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[course.fullName, look?.short, ...lines, ...chips]
        .filter(Boolean)
        .join(', ')}
      onPress={() => void open()}
      {...press.handlers}
    >
      <View
        ref={ref}
        collapsable={false}
        style={[styles.row, quiet && styles.quiet, hole && styles.hole]}
      >
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: color.onSurface }, press.layer]}
        />
        {look ? (
          <SubjectAvatar
            short={look.short}
            tone={look.tone}
            shape={look.shape}
            size={40}
            past={quiet}
          />
        ) : null}
        <View style={styles.body}>
          <Text style={[type.bodyL, quiet ? styles.muted : styles.ink]} numberOfLines={2}>
            {course.fullName}
          </Text>
          {lines.map((line) => (
            <Text key={line} style={[type.bodyM, styles.muted]} numberOfLines={1}>
              {line}
            </Text>
          ))}
        </View>
        {chips.length > 0 ? (
          <View style={styles.chips}>
            {chips.map((chip) => (
              <View key={chip} style={styles.chip}>
                <Text style={[type.labelM, styles.chipText]} maxFontSizeMultiplier={1.3}>
                  {chip}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    minHeight: 72,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: color.surfaceContainer,
    overflow: 'hidden',
  },
  quiet: { backgroundColor: color.surfaceContainerLow },
  hole: { opacity: 0 },
  body: { flex: 1, minWidth: 0, gap: 2 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  chips: { alignItems: 'flex-end', gap: 4 },
  chip: {
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: color.secondaryContainer,
  },
  chipText: { color: color.onSecondaryContainer },
})
