import { useIsFocused } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'

import { ApiError } from '@/api/client'
import { useOnline } from '@/api/online'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { Icon } from '@/components/Icon'
import { LiveDot } from '@/components/LiveDot'
import { SavedNotice } from '@/components/SavedNotice'
import { Skeleton } from '@/components/Skeleton'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { Waiting } from '@/components/Waiting'
import { haptic } from '@/design/haptics'
import { useDateTimeFormat } from '@/i18n/format'
import { RemindSwitch } from '@/quiz/RemindSwitch'
import { color, radius, space, type } from '@/theme'
import { useTimetableText } from '@/timetable/hooks'

import {
  answerChoice,
  answerIs,
  lookAgain,
  Unsure,
  useChoice,
  withdrawChoice,
  type Choice,
  type ChoiceOption,
} from './api'

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
/** A date on that weekday (4 January 2026 was a Sunday), for its name in the app's language. */
const dayDate = (day: string) => `2026-01-${String(4 + DAYS.indexOf(day)).padStart(2, '0')}`
const hours = (from: string, to: string) => `${from.slice(0, 5)}–${to.slice(0, 5)}`

/** Now: every second in the last minute and a half before it opens, else every half minute. */
function useClock(opensAt: number | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const left = opensAt === null ? Infinity : opensAt - now
    const timer = setTimeout(() => setNow(Date.now()), left > 0 && left < 90_000 ? 1000 : 30_000)
    return () => clearTimeout(timer)
  }, [now, opensAt])
  return now
}

/**
 * A choice or a group choice (lab slots) on its activity screen (`courses-ux/03` §3.11–3.12): before
 * it opens, when (to the second in the last minute), Remind me, and the options if Campus Virtual
 * shows them; open, live: options with their places and the student's classes at the same time.
 * Joining, changing and leaving ask first, twice when it can't be changed; a place taken meanwhile
 * is said plainly and the list read again. When nobody can say whether an answer was saved, it looks
 * until it can, and only then says so or lets them try again.
 */
export function ChoiceView({ cmid, enabled }: { cmid: number; enabled: boolean }) {
  const { t } = useTranslation()
  const shown = useIsFocused()
  const snackbar = useSnackbar()
  const format = useDateTimeFormat()
  const online = useOnline()
  const query = useChoice(cmid, { enabled, shown })
  const choice = query.data
  const opensAt = choice?.opensAt ? Date.parse(choice.opensAt) : null
  const waiting = choice?.state === 'notOpen' && opensAt !== null
  const now = useClock(waiting ? opensAt : null)
  /** The options ticked here; null = as Campus Virtual has them. */
  const [picked, setPicked] = useState<number[] | null>(null)
  const [asking, setAsking] = useState(false)
  // The question asked last stays while its dialog closes.
  const [ask, setAsk] = useState<{ what: 'answer' | 'withdraw'; step: 1 | 2; option: string }>({
    what: 'answer',
    step: 1,
    option: '',
  })
  const [busy, setBusy] = useState(false)
  /** Something was sent and nobody could say yet whether it was saved. */
  /** The answer couldn't be read after it was sent: it may be saved, or it is. */
  const [looking, setLooking] = useState<'unknown' | 'made' | null>(null)
  const [trouble, setTrouble] = useState<{ text: string; wanted: number[] } | null>(null)

  // At the opening second, read it again: the options become choosable.
  const { refetch } = query
  useEffect(() => {
    if (!waiting) return
    const left = opensAt - Date.now()
    if (left > 2_147_000_000) return
    const timer = setTimeout(() => void refetch(), Math.max(left + 500, 5000))
    return () => clearTimeout(timer)
  }, [waiting, opensAt, refetch, query.dataUpdatedAt])

  if (!choice)
    return query.isError ? (
      <Banner
        tone="error"
        title={t('activity.loadFailed')}
        action={
          <Button label={t('activity.retry')} variant="text" onPress={() => void refetch()} />
        }
      >
        {t('activity.loadFailedAbout')}
      </Banner>
    ) : enabled ? (
      <Waiting label={t('choice.loading')} style={styles.view}>
        <Skeleton style={styles.skLine} />
        <Skeleton style={styles.skRow} />
        <Skeleton style={styles.skRow} />
      </Waiting>
    ) : null

  const group = choice.kind === 'group'
  const multiple = !group && choice.allowMultiple === true
  const final = choice.allowUpdate === false
  const chosen = choice.options.filter((option) => option.chosen)
  const selection = picked ?? chosen.map((option) => option.id)
  const names = (options: ChoiceOption[]) => options.map((option) => option.text).join(', ')
  const selected = choice.options.filter((option) => selection.includes(option.id))
  const changed =
    selection.length > 0 &&
    (selection.length !== chosen.length || chosen.some((option) => !selection.includes(option.id)))
  const canAnswer = choice.canAnswer && online && !looking

  const toggle = (option: ChoiceOption) => {
    haptic('selection')
    setTrouble(null)
    setPicked(
      !multiple
        ? [option.id]
        : selection.includes(option.id)
          ? selection.filter((id) => id !== option.id)
          : [...selection, option.id],
    )
  }
  const askFor = (what: 'answer' | 'withdraw') => {
    setAsk({ what, step: 1, option: names(what === 'answer' ? selected : chosen) })
    setAsking(true)
  }

  const saved = () => {
    haptic('success')
    snackbar(
      ask.what === 'answer'
        ? group
          ? t('choice.joined', { option: ask.option })
          : t('choice.saved')
        : t(group ? 'choice.left' : 'choice.removed'),
    )
    setPicked(null)
  }

  /** Looks until Campus Virtual says whether it was saved; it says so even after they left. */
  const look = async (wanted: number[], made: boolean) => {
    setLooking(made ? 'made' : 'unknown')
    const done = await lookAgain(cmid, wanted)
    setLooking(null)
    if (done) saved()
    else if (done === false && !made) {
      haptic('reject')
      setTrouble({ text: t('choice.failed'), wanted })
    }
  }

  const run = async () => {
    const wanted = ask.what === 'answer' ? selection : []
    setBusy(true)
    setTrouble(null)
    try {
      if (ask.what === 'answer') await answerChoice(cmid, wanted)
      else await withdrawChoice(cmid)
      saved()
    } catch (error) {
      const known = error instanceof ApiError ? error : null
      if (error instanceof Unsure) void look(wanted, error.made)
      else if (known?.type === 'campus-virtual-choice-full') {
        haptic('reject')
        setTrouble({ text: t('choice.lost', { option: ask.option }), wanted })
        setPicked(null)
        void refetch()
      } else {
        haptic('reject')
        if (known?.type === 'campus-virtual-not-allowed') void refetch()
        const body = (known && known.status < 500 ? (known.body ?? {}) : {}) as {
          detail?: string
          reasons?: string[]
          reason?: 'closed' | null
        }
        const why = body.reasons?.length
          ? body.reasons.join(' ')
          : body.reason
            ? t(`choice.reason.${body.reason}`)
            : body.detail
        setTrouble({
          text: why ? t('choice.refused', { message: why }) : t('choice.failed'),
          wanted,
        })
      }
    }
    setBusy(false)
    setAsking(false)
  }

  // Once saved it can't be changed, or Campus Virtual doesn't say that it can: a second, plainer
  // question.
  const twice = ask.what === 'answer' && choice.allowUpdate !== true
  const [title, about, go] =
    ask.step === 2
      ? [
          t('choice.sure'),
          t(final ? 'choice.final' : 'choice.maybeFinal'),
          t(group ? 'choice.joinShort' : 'choice.saveShort'),
        ]
      : ask.what === 'withdraw'
        ? group
          ? [
              t('choice.leaveTitle', { option: ask.option }),
              t('choice.leaveBody'),
              t('choice.leave'),
            ]
          : [t('choice.removeTitle'), t('choice.withdrawBody'), t('choice.remove')]
        : [
            t(group ? 'choice.joinTitle' : 'choice.saveTitle', { option: ask.option }),
            t(group ? 'choice.joinBody' : 'choice.answerBody', { name: choice.name }),
            twice ? t('choice.continue') : t(group ? 'choice.joinShort' : 'choice.saveShort'),
          ]

  return (
    <View style={styles.view}>
      <Window choice={choice} now={now} />
      {waiting && opensAt > now ? (
        <View style={styles.remind}>
          <RemindSwitch
            cmid={cmid}
            kind="signupOpens"
            watched={choice.watched}
            onOpen={() => void refetch()}
          />
        </View>
      ) : null}
      {looking ? (
        <Banner tone="warning">
          {t(looking === 'made' ? 'assign.written' : 'choice.looking')}
        </Banner>
      ) : query.isError || !online ? (
        // Not "Live" when the last read failed: what shows is the copy from before.
        <SavedNotice query={query} />
      ) : choice.state === 'open' ? (
        <View style={styles.live}>
          <LiveDot />
          <Text style={[type.labelM, styles.muted]}>
            {t('choice.live', { time: format.time(query.dataUpdatedAt) })}
          </Text>
        </View>
      ) : null}
      {final && chosen.length === 0 && choice.state !== 'closed' ? (
        <Text style={[type.bodyM, styles.ink]}>{t('choice.once')}</Text>
      ) : null}
      {chosen.length > 0 ? (
        <View style={styles.answer}>
          <Icon name="checkCircle" size={28} color={color.success} />
          <Text style={[type.bodyL, styles.ink, styles.flex]}>
            {t(group ? 'choice.youreIn' : 'choice.yourChoice', { option: names(chosen) })}
          </Text>
          {choice.canRemove && online && !looking ? (
            <Button
              label={t(group ? 'choice.leave' : 'choice.remove')}
              variant="text"
              size="sm"
              onPress={() => askFor('withdraw')}
            />
          ) : null}
        </View>
      ) : null}
      {trouble && !answerIs(choice, trouble.wanted) ? (
        <Banner tone="error">{trouble.text}</Banner>
      ) : null}
      {choice.options.length === 0 ? (
        <Text style={[type.bodyM, styles.muted]}>
          {t(choice.state === 'notOpen' ? 'choice.optionsLater' : 'choice.noOptions')}
        </Text>
      ) : (
        <View
          style={styles.options}
          accessibilityRole={multiple ? undefined : 'radiogroup'}
          accessibilityLabel={choice.name}
        >
          {choice.options.map((option) => (
            <Option
              key={option.id}
              option={option}
              multiple={multiple}
              answerable={canAnswer}
              on={selection.includes(option.id)}
              onPress={() => toggle(option)}
            />
          ))}
        </View>
      )}
      {choice.canAnswer && (changed || chosen.length === 0) ? (
        <Button
          label={
            !online
              ? t('forum.needsConnection')
              : group
                ? changed
                  ? t(chosen.length > 0 ? 'choice.moveTo' : 'choice.join', {
                      option: names(selected),
                    })
                  : t('choice.joinNone')
                : t(chosen.length > 0 ? 'choice.change' : 'choice.save')
          }
          icon={group ? 'howToReg' : 'howToVote'}
          size="lg"
          disabled={!changed || busy || !online || looking !== null}
          onPress={() => askFor('answer')}
        />
      ) : null}
      {!choice.canAnswer && choice.reason && choice.state !== 'closed' ? (
        <Text style={[type.bodyM, styles.muted]}>{t(`choice.reason.${choice.reason}`)}</Text>
      ) : null}
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        busy={busy}
        icon={ask.what === 'withdraw' ? 'block' : group ? 'howToReg' : 'howToVote'}
        title={title}
        actions={
          <>
            <Button
              label={t('choice.cancel')}
              variant="text"
              disabled={busy}
              onPress={() => setAsking(false)}
            />
            <Button
              label={go}
              variant={ask.what === 'withdraw' ? 'textDanger' : 'text'}
              loading={busy}
              onPress={() => {
                if (twice && ask.step === 1) setAsk({ ...ask, step: 2 })
                else void run()
              }}
            />
          </>
        }
      >
        {about}
      </Dialog>
    </View>
  )
}

/**
 * The last minute before it opens, to the second. Further away the line under the title says when,
 * and so it does for the closing; a choice closed without a date says it here.
 */
function Window({ choice, now }: { choice: Choice; now: number }) {
  const { t } = useTranslation()
  const left = choice.state === 'notOpen' && choice.opensAt ? Date.parse(choice.opensAt) - now : 0
  if (left > 0 && left < 60_000)
    return (
      <Text style={[type.titleL, styles.opens]} accessibilityLiveRegion="polite">
        {t('choice.opensInSeconds', { seconds: Math.ceil(left / 1000) })}
      </Text>
    )
  return choice.state === 'closed' && !choice.closesAt ? (
    <Text style={[type.titleM, styles.muted]}>{t('choice.closed')}</Text>
  ) : null
}

function Option({
  option,
  multiple,
  answerable,
  on,
  onPress,
}: {
  option: ChoiceOption
  multiple: boolean
  answerable: boolean
  on: boolean
  onPress: () => void
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const { capacity, taken, slot } = option
  const disabled = !answerable || (option.full && !option.chosen)
  // UPT names lab slots by their time ("Tuesday 16:00-18:00"): the slot line would repeat it.
  const slotLine =
    slot && !(slot.startsAt && option.text.includes(slot.startsAt.slice(0, 5)))
      ? [
          text.weekday(dayDate(slot.day)),
          slot.startsAt && slot.endsAt ? hours(slot.startsAt, slot.endsAt) : null,
        ]
          .filter(Boolean)
          .join(' ')
      : null
  const places =
    capacity !== null
      ? option.full
        ? t('choice.full')
        : taken !== null
          ? t('choice.taken', { taken, max: capacity, left: capacity - taken })
          : t('choice.capacity', { max: capacity })
      : taken !== null
        ? t('choice.answers', { count: taken })
        : null
  const clashes = option.clashes.map((clash) =>
    t('choice.clash', {
      subject: clash.subject,
      kind: text.kinds(clash.kinds).toLocaleLowerCase(),
      time: hours(clash.startsAt, clash.endsAt),
    }),
  )
  return (
    <Pressable
      accessibilityRole={multiple ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={[
        option.text,
        option.chosen ? t('choice.yours') : null,
        slotLine,
        places,
        ...clashes,
      ]
        .filter(Boolean)
        .join(', ')}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        on && styles.optionOn,
        pressed && styles.pressed,
        disabled && !option.chosen && styles.dim,
      ]}
    >
      {answerable ? (
        <Icon
          name={
            multiple
              ? on
                ? 'checkBox'
                : 'checkBoxOutlineBlank'
              : on
                ? 'radioButtonChecked'
                : 'radioButtonUnchecked'
          }
          color={on ? color.primary : color.onSurfaceVariant}
        />
      ) : null}
      <View style={[styles.flex, styles.lines]}>
        <Text style={[type.bodyL, styles.ink]}>{option.text}</Text>
        {slotLine ? <Text style={[type.bodyM, styles.muted]}>{slotLine}</Text> : null}
        {capacity !== null && taken !== null ? (
          <View style={styles.bar}>
            <View
              style={[
                styles.fill,
                option.full && styles.fillFull,
                { width: `${Math.min(100, (taken / Math.max(1, capacity)) * 100)}%` },
              ]}
            />
          </View>
        ) : null}
        {places ? (
          <Text style={[type.bodyS, option.full ? styles.error : styles.muted]}>{places}</Text>
        ) : null}
        {clashes.map((clash) => (
          <View key={clash} style={styles.clash}>
            <Icon name="warning" size={16} color={color.error} />
            <Text style={[type.bodyS, styles.error, styles.flex]}>{clash}</Text>
          </View>
        ))}
      </View>
      {option.chosen ? <Icon name="checkCircle" color={color.primary} /> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  view: { gap: space.md },
  opens: { color: color.primary, fontVariant: ['tabular-nums'] },
  remind: { borderRadius: radius.lgInc, overflow: 'hidden' },
  live: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  answer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceContainerHigh,
  },
  options: { gap: 2, borderRadius: radius.lgInc, overflow: 'hidden' },
  option: {
    flexDirection: 'row',
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.xs,
    backgroundColor: color.surfaceContainer,
  },
  optionOn: { backgroundColor: color.surfaceContainerHighest },
  pressed: { opacity: 0.8 },
  dim: { opacity: 0.7 },
  lines: { gap: 4 },
  bar: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: color.outlineVariant,
  },
  fill: { height: 4, borderRadius: 2, backgroundColor: color.primary },
  fillFull: { backgroundColor: color.error },
  clash: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
  skLine: { height: 20, width: '66%', borderRadius: 8 },
  skRow: { height: 64, borderRadius: radius.md },
})
