import { usePathname, useRouter, useSegments } from 'expo-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { FadeIn, FadeOut, SlideInDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  isRunning,
  onHandInEnd,
  resumeHandIns,
  useHandIns,
  type HandIn,
} from '@/activity/assign/handIns'
import { useSaveJobs, type SaveJob } from '@/files/saveJobs'
import { color, space, type } from '@/theme'

import { Icon } from './Icon'
import { LoadingIndicator } from './Shape'
import { useLiveBarOffset, useSnackbar } from './Snackbar'
import { Text } from './Text'

/** The tabs' nav bar (its height in `(tabs)/_layout.tsx`): the live bar sits right above it. */
const NAV_BAR = 80
const HEIGHT = 56

/**
 * The live bar (`mobile-d/02` "Live bar"): one strip above the nav bar (at the foot of a pushed
 * screen) while something keeps running after its screen closed: a hand-in ("Handing in Lab 6
 * report, 42 %") or a course being saved for offline ("Saving DSA files, 12 of 48"); with both, the
 * hand-in leads and the save is its second line. Tapping it goes back to what owns it; TalkBack
 * hears one button. Snackbars sit above it. A hand-in that ends while its screen is closed says so
 * in a snackbar ("Lab 6 report: handed in", View), since the bar just goes.
 */
export function LiveBar() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const pathname = usePathname()
  const segments = useSegments() as string[]
  const handIns = useHandIns()
  const saves = useSaveJobs()
  const snackbar = useSnackbar()

  // Signed in, at start: a hand-in the app was closed on goes on here, before its screen opens.
  useEffect(() => resumeHandIns(), [])

  useEffect(
    () =>
      onHandInEnd((job) => {
        if (pathname === `/activity/${job.cmid}`) return
        snackbar(
          job.step === 'done' || job.failure?.kind === 'written'
            ? t(job.drafts ? 'assign.send.endedDraft' : 'assign.send.endedDone', { name: job.name })
            : t(
                job.failure?.kind === 'unknown'
                  ? 'assign.send.endedUnknown'
                  : 'assign.send.endedFailed',
                { name: job.name },
              ),
          {
            label: t('assign.send.view'),
            onPress: () =>
              router.push({ pathname: '/activity/[cmid]', params: { cmid: String(job.cmid) } }),
          },
        )
      }),
    [pathname, snackbar, router, t],
  )

  const hand = [...handIns.values()].find(
    (h) => isRunning(h.step) && pathname !== `/activity/${h.cmid}`,
  )
  const save = [...saves.values()].find((j) => j.running && pathname !== `/courses/${j.courseId}`)
  const lineOf = (item: HandIn | SaveJob) =>
    'step' in item
      ? item.step === 'checking'
        ? t('assign.send.liveChecking', { name: item.name })
        : item.step === 'stopping'
          ? t('assign.send.liveStopping', { name: item.name })
          : item.waiting
            ? t('assign.send.liveWaiting', { name: item.name })
            : item.total > 0
              ? t(item.drafts ? 'assign.send.livePercentDraft' : 'assign.send.livePercent', {
                  name: item.name,
                  percent: Math.min(100, Math.round((item.sent / item.total) * 100)),
                })
              : t(item.drafts ? 'assign.send.liveDraft' : 'assign.send.live', { name: item.name })
      : t('assign.send.liveSaving', { name: item.name, done: item.done, total: item.total })
  const first = hand ?? save ?? null
  const second = hand && save ? save : null
  const height = first ? HEIGHT + (second ? 20 : 0) : 0
  useLiveBarOffset(height)
  if (!first) return null

  const open = () =>
    'step' in first
      ? router.push({ pathname: '/activity/[cmid]', params: { cmid: String(first.cmid) } })
      : router.navigate({
          pathname: '/courses/[courseId]',
          params: { courseId: String(first.courseId) },
        })
  const inTabs = segments.includes('(tabs)')
  const line = lineOf(first)
  return (
    // Its place is the plain view's: a view that came in with a layout animation keeps the place
    // it came in at.
    <View
      style={[styles.place, { bottom: (inTabs ? NAV_BAR : 0) + insets.bottom }]}
      pointerEvents="box-none"
    >
      <Animated.View
        entering={SlideInDown.springify().damping(30).stiffness(400)}
        exiting={FadeOut.duration(150)}
        style={[styles.bar, { minHeight: height }]}
      >
        <Pressable
          style={styles.press}
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={t('assign.send.liveReturn', {
            what: second ? `${line}. ${lineOf(second)}` : line,
          })}
        >
          <LoadingIndicator size={28} contained={false} tint={color.primary} />
          <View style={styles.flex}>
            <Text style={[type.labelL, styles.ink]} numberOfLines={1}>
              {line}
            </Text>
            {second ? (
              <Animated.View entering={FadeIn}>
                <Text style={[type.bodyS, styles.muted]} numberOfLines={1}>
                  {lineOf(second)}
                </Text>
              </Animated.View>
            ) : null}
          </View>
          <Icon name="chevronRight" color={color.onSurfaceVariant} />
        </Pressable>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0, zIndex: 20 },
  bar: {
    justifyContent: 'center',
    backgroundColor: color.surfaceContainerHigh,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.outlineVariant,
  },
  press: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
