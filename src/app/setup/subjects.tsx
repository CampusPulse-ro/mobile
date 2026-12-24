import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { EmptyState, ErrorState, LoadingState } from '@/components/States'
import { Button } from '@/components/Button'
import { useSnackbar } from '@/components/Snackbar'
import { SwitchGraphic } from '@/components/Switch'
import { haptic } from '@/design/haptics'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'
import {
  addDays,
  aheadOf,
  campusInstant,
  campusToday,
  mondayOf,
  useClassText,
  useGroupChoices,
  useMySubjects,
  useSaveSetup,
  useSemester,
  useSettings,
  type ChoiceSubject,
  type DayOfWeek,
  type OfferedSlot,
} from '@/timetable'
import { ChoiceRow } from '@/timetable/Choice'
import { SetupHeader } from '@/timetable/SetupHeader'

/** Whether a subject is taken, and at which offered slot (null: none picked yet). */
type SubjectState = { on: boolean; slot: string | null }

const DAYS_FROM_MONDAY: Record<DayOfWeek, number> = {
  monday: 0,
  tuesday: 1,
  wednesday: 2,
  thursday: 3,
  friday: 4,
  saturday: 5,
  sunday: 6,
}

/**
 * Setup step 3: the subjects this group chooses. `optional` ones are turned on or off;
 * `pickSlot` ones (everyone takes them) need one of the offered times. Skip saves only the group.
 * `alone`: from Profile, a banner or a notification, the subjects without the steps before them; the
 * group stays, and it goes back where it came from. `semester`: the coming one's, beside this one's.
 */
export default function SubjectsStep() {
  const { t } = useTranslation()
  const router = useRouter()
  const format = useDateTimeFormat()
  const text = useClassText()
  const params = useLocalSearchParams<{ groupId?: string; semester?: string; alone?: string }>()
  const alone = params.alone === '1'
  const navigation = useNavigation()
  const settings = useSettings()
  const ahead = aheadOf(settings.data, params.semester)
  const groupBefore = ahead?.studyGroup?.id
  const groupId = params.groupId ?? (ahead ? groupBefore : settings.data?.studyGroup?.id)
  const choices = useGroupChoices(groupId)
  const before = useGroupChoices(groupBefore === groupId ? undefined : groupBefore)
  const mine = useMySubjects()
  const semester = useSemester()
  const save = useSaveSetup()
  const snackbar = useSnackbar()
  const insets = useSafeAreaInsets()
  const [changed, setChanged] = useState<Record<string, SubjectState>>({})

  const subjects = (choices.data ?? []).filter((s) => s.choice !== 'fixed')
  const mustPick = subjects.filter((s) => s.choice === 'pickSlot')
  const optional = subjects.filter((s) => s.choice === 'optional')
  const allWeeks = semester.data?.weeks.length ?? 0
  // What the student chose lists every semester's subjects: only this step's are its business. The
  // coming semester's are those that its group offers, or the one picked for it before does.
  const theirs = new Set([...(choices.data ?? []), ...(before.data ?? [])].map((s) => s.id))
  const chosenHere = (mine.data ?? []).filter((m) =>
    ahead ? theirs.has(m.subjectId) : !m.fromAnotherSemester,
  )

  /** What's on screen for a subject: the student's change, else what they saved, else a default. */
  const pickOf = (subject: ChoiceSubject): SubjectState => {
    const local = changed[subject.id]
    if (local) return local
    const saved = mine.data?.find((s) => s.subjectId === subject.id)
    const savedSlot = subject.offers.some((o) => o.id === saved?.offeredSlotId)
      ? (saved?.offeredSlotId ?? null)
      : null
    const onlyOffer = subject.offers.length === 1 ? (subject.offers[0]?.id ?? null) : null
    return {
      on: subject.choice === 'pickSlot' || Boolean(saved),
      slot: savedSlot ?? onlyOffer,
    }
  }
  const setPick = (subject: ChoiceSubject, pick: SubjectState) =>
    setChanged((previous) => ({ ...previous, [subject.id]: pick }))

  // Any week shows the right weekday name and time; this one is as good as another.
  const monday = mondayOf(campusToday())
  const describeOffer = (offer: OfferedSlot) => {
    const date = addDays(monday, DAYS_FROM_MONDAY[offer.weekday])
    const when = `${format.weekday(campusInstant(date, '12:00'))} ${format.timeRange(
      campusInstant(date, offer.startsAt),
      campusInstant(date, offer.endsAt),
    )}`
    const weeks =
      offer.weeks.length > 0 && offer.weeks.length < allWeeks
        ? t('setup.subjects.weeks', { weeks: offer.weeks.join(', ') })
        : null
    return {
      title: when,
      subtitle: [text.kinds(offer.kinds), offer.room, weeks].filter(Boolean).join(' · '),
    }
  }

  /** Back to where the steps were opened from; the first setup goes on to Today. */
  const leave = () => {
    const root = navigation.getParent()
    if ((alone || ahead) && root?.canGoBack()) root.goBack()
    else router.replace('/')
  }

  /** `none`: the student takes none of the optional ones, which is an answer too. */
  const finish = (withSubjects: boolean, none = false) => {
    const picks = withSubjects
      ? subjects
          .filter((s) => {
            const pick = pickOf(s)
            return s.choice === 'optional' ? pick.on && !none : pick.slot !== null
          })
          .map((s) => ({ subjectId: s.id, offeredSlotId: pickOf(s).slot }))
      : []
    // A subject everyone takes at a time they pick can't be left without a time: say which.
    const missingTime = withSubjects
      ? subjects.filter(
          (s) => s.choice === 'pickSlot' && s.offers.length > 0 && pickOf(s).slot === null,
        )
      : []
    if (missingTime.length > 0) {
      Alert.alert(
        t('setup.subjects.missingTimeTitle'),
        t('setup.subjects.missingTime', { subjects: missingTime.map((s) => s.name).join(', ') }),
      )
      return
    }
    // Drop every saved pick that no longer applies: turned off here, or (after a group change)
    // a subject the new group doesn't offer. Skip keeps the picks the new group still has.
    const pickedIds = new Set(picks.map((p) => p.subjectId))
    const offeredIds = new Set(subjects.map((s) => s.id))
    const drops = chosenHere
      .filter((m) => (withSubjects ? !pickedIds.has(m.subjectId) : !offeredIds.has(m.subjectId)))
      .map((m) => m.subjectId)
    const answers = withSubjects ? ((ahead ?? settings.data)?.semesterId ?? null) : null
    save.mutate(
      { groupId: alone ? null : (groupId ?? null), picks, drops, answers },
      {
        onSuccess: () => {
          haptic('success')
          snackbar(
            alone
              ? t('setup.subjectsSaved')
              : ahead
                ? t('setup.ahead.saved', { number: ahead.number })
                : t('setup.saved'),
          )
          leave()
        },
        onError: () => haptic('reject'),
      },
    )
  }

  const renderSubject = (subject: ChoiceSubject) => {
    const pick = pickOf(subject)
    const picked = subject.offers.find((o) => o.id === pick.slot)
    const saved = mine.data?.find((s) => s.subjectId === subject.id)
    const moved = saved?.pickTimeAgain === true && !picked && pick.on
    const summary = picked
      ? [describeOffer(picked).title, picked.room].filter(Boolean).join(' · ')
      : moved
        ? t('setup.subjects.timeMoved')
        : pick.on && subject.offers.length > 0
          ? t('setup.subjects.pickTime')
          : t('setup.subjects.notPicked')
    const toggle = () => setPick(subject, { ...pick, on: !pick.on })
    return (
      <View key={subject.id} style={styles.subject}>
        {subject.choice === 'optional' ? (
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: pick.on }}
            accessibilityLabel={`${subject.name}, ${summary}`}
            onPress={toggle}
            style={styles.subjectHeader}
          >
            <View style={styles.subjectText}>
              <Text style={styles.subjectName}>{subject.name}</Text>
              <Text style={[styles.subjectSummary, moved && styles.moved]}>{summary}</Text>
            </View>
            <SwitchGraphic on={pick.on} />
          </Pressable>
        ) : (
          <View style={styles.subjectHeader} accessible>
            <View style={styles.subjectText}>
              <Text style={styles.subjectName}>{subject.name}</Text>
              <Text style={[styles.subjectSummary, moved && styles.moved]}>{summary}</Text>
            </View>
          </View>
        )}
        {pick.on && subject.offers.length > 1 ? (
          <View accessibilityRole="radiogroup" style={styles.offers}>
            {subject.offers.map((offer, index) => {
              const { title, subtitle } = describeOffer(offer)
              return (
                <ChoiceRow
                  key={offer.id}
                  title={title}
                  subtitle={subtitle}
                  selected={offer.id === pick.slot}
                  first={index === 0}
                  last={index === subject.offers.length - 1}
                  onPress={() => setPick(subject, { on: true, slot: offer.id })}
                />
              )
            })}
          </View>
        ) : null}
      </View>
    )
  }

  const failed = [choices, mine, before].find((query) => query.isError && !query.data)
  const pickedCount = optional.filter((s) => pickOf(s).on).length
  let body
  if (choices.isPending || mine.isPending || before.isLoading) {
    body = <LoadingState />
  } else if (failed) {
    body = <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />
  } else if (subjects.length === 0) {
    body = <EmptyState title={t('setup.subjects.none')} about={t('setup.subjects.noneAbout')} />
  } else {
    body = (
      <>
        {mustPick.length > 0 ? (
          <>
            <Text style={styles.section}>{t('setup.subjects.everyonePicks')}</Text>
            {mustPick.map(renderSubject)}
          </>
        ) : null}
        {optional.length > 0 ? (
          <>
            <Text style={styles.section}>
              {t('setup.subjects.optional', { picked: pickedCount, total: optional.length })}
            </Text>
            {optional.map(renderSubject)}
            {/* Said, not left open: until then the app asks for them. */}
            {pickedCount === 0 ? (
              <View style={styles.none}>
                <Button
                  label={t('setup.subjects.takeNone')}
                  icon="check"
                  variant="text"
                  disabled={save.isPending}
                  onPress={() => finish(true, true)}
                />
              </View>
            ) : null}
          </>
        ) : null}
      </>
    )
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <SetupHeader
          step={alone ? undefined : 3}
          semester={ahead?.number}
          heading={t('setup.subjects.heading')}
          about={t(alone ? 'setup.subjects.aboutAlone' : 'setup.subjects.about')}
        />
        {body}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
        {save.isError ? <Text style={styles.problem}>{t('setup.saveFailed')}</Text> : null}
        <View style={styles.buttons}>
          {alone ? null : (
            <View style={styles.button}>
              <Button
                label={t('setup.skip')}
                variant="tonal"
                size="lg"
                disabled={save.isPending || !groupId}
                onPress={() => finish(false)}
              />
            </View>
          )}
          <View style={styles.button}>
            <Button
              label={t(alone ? 'setup.save' : 'setup.done')}
              size="lg"
              loading={save.isPending}
              disabled={choices.data === undefined || mine.data === undefined}
              onPress={() => finish(true)}
            />
          </View>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xxl,
    gap: space.md,
  },
  screen: { flex: 1, backgroundColor: color.surface },
  section: {
    ...type.labelL,
    fontFamily: 'RobotoFlex-SemiBold',
    color: color.primary,
    marginTop: space.lg,
  },
  subject: {
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
    overflow: 'hidden',
    gap: 2,
  },
  subjectHeader: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  subjectText: { flex: 1, gap: 2 },
  offers: { gap: 2, padding: 4, paddingTop: 0 },
  subjectName: { ...type.bodyL, color: color.onSurface },
  subjectSummary: { ...type.bodyM, color: color.onSurfaceVariant },
  moved: { color: color.error },
  footer: {
    backgroundColor: color.surfaceContainer,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md,
    gap: space.sm,
  },
  none: { alignItems: 'flex-start' },
  buttons: { flexDirection: 'row', gap: space.md },
  button: { flex: 1 },
  problem: { ...type.bodyM, color: color.error },
})
