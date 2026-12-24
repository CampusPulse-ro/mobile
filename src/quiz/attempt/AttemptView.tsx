import { useKeepAwake } from 'expo-keep-awake'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native'
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { fateOf } from '@/api/client'
import { useOnline } from '@/api/online'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { DrawnCheck } from '@/components/DrawnCheck'
import { Icon } from '@/components/Icon'
import { List, ListItem } from '@/components/List'
import { SecureContext } from '@/components/secure'
import { LoadingIndicator } from '@/components/Shape'
import { Sheet, SheetScrollView } from '@/components/Sheet'
import { useSnackbar } from '@/components/Snackbar'
import { Steps } from '@/components/Steps'
import { SwitchRow } from '@/components/Switch'
import { Text } from '@/components/Text'
import { BAR, TopAppBar } from '@/components/TopAppBar'
import { WavyProgress } from '@/components/WavyProgress'
import { haptic } from '@/design/haptics'
import { useBack } from '@/forms/useBack'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'

import { num, STATE_LOOK } from '../text'
import type { AttemptSummary, Finished } from './api'
import { countdown, useLeftSpoken, useSeconds } from './clock'
import { isAnswered } from './draft'
import { countsDown, type SaidAnswer } from './kept'
import { QuizQuestion } from './QuizQuestion'
import { closeSession, Closing, type AttemptSession, type AttemptState } from './session'
import { UnsavedCard } from './UnsavedCard'

/**
 * Taking a quiz (`mobile-d/05` §5.1, the web's `AttemptSurface`): what is left on the server's
 * clock and whether the answers are saved, always in sight; the page's questions; the map of them
 * all when the quiz lets the student go anywhere, or Next only, which can't be undone; then the
 * summary and handing in, asked twice. Leaving the screen ends nothing: the attempt goes on, and
 * the live bar and a notification lead back to it.
 */
export function AttemptView({ session }: { session: AttemptSession }) {
  useKeepAwake('campuspulse-quiz')
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const snackbar = useSnackbar()
  const online = useOnline()
  const format = useDateTimeFormat()
  const state = useSyncExternalStore(session.subscribe, session.snapshot)
  const { attempt, page, nextPage, timeUp, ended, refused, uploading } = state
  const { quiz } = session
  const [view, setView] = useState<'questions' | 'summary'>('questions')
  const [direction, setDirection] = useState<1 | -1>(1)
  const [summary, setSummary] = useState<AttemptSummary | null>(null)
  const [map, setMap] = useState(false)
  const [busy, setBusy] = useState<'page' | 'summary' | 'submit' | null>(null)
  const [checking, setChecking] = useState<number | null>(null)
  const [moving, setMoving] = useState(false)
  const [dontAsk, setDontAsk] = useState(false)
  const [submitting, setSubmitting] = useState<0 | 1 | 2>(0)
  /** Why the last tap on Submit didn't hand it in: said in its dialog, which covers the rest. */
  const [notSubmitted, setNotSubmitted] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [header, setHeader] = useState(0)
  const scroll = useRef<KeyboardAwareScrollViewRef>(null)

  const secure = quiz.restrictions.secureWindow && !quiz.restrictions.openBook
  const locked = timeUp !== null || attempt.state !== 'inProgress' || ended !== null
  const last = nextPage === null
  const questions = (state.pages.get(page)?.slots ?? [])
    .map((slot) => state.questions.get(slot))
    .filter((q) => q !== undefined)

  // Back on this screen: the answers as Campus Virtual has them now.
  useEffect(() => {
    void session.refresh()
  }, [session])
  // Handed in and read: nothing is left to come back to.
  useEffect(() => {
    session.show(true)
    return () => {
      session.show(false)
      if (session.state.ended) closeSession(session)
      else void session.flush()
    }
  }, [session])

  const leave = () => {
    setLeaving(false)
    if (router.canGoBack()) router.back()
    else router.replace({ pathname: '/activity/[cmid]', params: { cmid: String(quiz.cmid) } })
  }
  const back = () => {
    if (ended) leave()
    else if (view === 'summary' && attempt.state === 'inProgress') setView('questions')
    else setLeaving(true)
  }
  useBack(back)

  /** Its time is up, and only the student can hand it in, as it is. */
  const toSubmit = attempt.state === 'overdue' || timeUp === 'grace'
  const closing = t(
    attempt.state === 'overdue'
      ? 'quiz.closingGrace'
      : attempt.overdue === 'gracePeriod'
        ? 'quiz.closingSubmit'
        : 'quiz.closing',
  )
  /**
   * What went wrong; or nothing did: it is the end that comes, and the answers go with it, or it was
   * done and only couldn't be read again.
   */
  const tell = (error: unknown, failed: string, late = closing) => {
    if (error instanceof Closing) return snackbar(late)
    if (fateOf(error) === 'made') return snackbar(t('assign.written'))
    haptic('reject')
    snackbar(failed)
  }
  /** Runs something that takes a moment; what went wrong is said below. */
  const run = async (what: NonNullable<typeof busy>, job: () => Promise<void>, failed: string) => {
    setBusy(what)
    try {
      await job()
    } catch (error) {
      tell(error, failed)
    }
    setBusy(null)
  }
  const arrived = () => {
    setView('questions')
    scroll.current?.scrollTo({ y: 0, animated: false })
    AccessibilityInfo.announceForAccessibility(
      t('quiz.pageOf', { page: session.state.page + 1, count: attempt.pageCount }),
    )
  }
  /** A page read before opens without a connection too. */
  const canOpen = (target: number) => online || state.pages.has(target)
  const go = (target: number) => {
    setMap(false)
    setDirection(target >= page ? 1 : -1)
    if (state.pages.has(target)) {
      void session.goTo(target)
      return arrived()
    }
    void run(
      'page',
      async () => {
        await session.goTo(target)
        arrived()
      },
      t('quiz.pageFailed'),
    )
  }
  const swipe = (forward: boolean) => {
    const target = page + (forward ? 1 : -1)
    if ((forward ? !last && !locked : page > 0) && canOpen(target)) go(target)
  }
  const moveOn = () => {
    setMoving(false)
    setDirection(1)
    void run(
      'page',
      async () => {
        if (await session.moveOn(page)) arrived()
      },
      t('quiz.pageFailed'),
    )
  }
  const openSummary = () => {
    setMap(false)
    // Handed in before they are there, they would be missing.
    if (uploading.size > 0 && !session.closing) return snackbar(t('quiz.essay.stillUploading'))
    void run(
      'summary',
      async () => {
        // None: the end is seconds away, which the page says instead, clear of the button.
        setSummary(await session.summary())
        setView('summary')
        scroll.current?.scrollTo({ y: 0, animated: false })
      },
      t('quiz.summaryFailed'),
    )
  }
  const openMap = () => {
    setMap(true)
    // What the map shows of the other pages; without it, only this page's questions are known.
    void session
      .summary()
      .then((read) => read && setSummary(read))
      .catch(() => undefined)
  }
  const submit = async () => {
    setBusy('submit')
    try {
      const result = await session.finish()
      // A second tap: the first one is on its way, or the question has only just come up.
      if (result !== 'notYet') {
        setNotSubmitted(null)
        if (result === 'done') haptic('success')
        // Changed elsewhere: the banner says so, over the answers.
        else if (result === 'changed') setView('questions')
        else snackbar(t('quiz.essay.stillUploading'))
        setSubmitting(0)
      }
    } catch (error) {
      haptic('reject')
      setNotSubmitted(t(fateOf(error) === 'made' ? 'assign.written' : 'quiz.submitFailed'))
    }
    setBusy(null)
  }
  const about = async (job: () => Promise<unknown>, late?: string) => {
    try {
      await job()
    } catch (error) {
      tell(error, t('quiz.actionFailed'), late)
    }
  }
  const check = async (slot: number, job: () => Promise<unknown>) => {
    setChecking(slot)
    await about(job)
    setChecking(null)
  }

  const noMore = timeUp !== null && timeUp !== 'grace'
  const canNext = attempt.sequential ? online : canOpen(page + 1)
  const openHere = questions.some(
    (q) => q.input && !q.input.readOnly && !isAnswered(q, state.drafts.get(q.slot) ?? {}),
  )
  const refusedHere = questions.some((q) => refused.has(q.slot))
  /** The numbers of the questions whose answer Campus Virtual doesn't take. */
  const notTaken = [...refused]
    .map((slot) => state.questions.get(slot)?.number)
    .filter((number) => typeof number === 'string')
  return (
    <SecureContext.Provider value={secure}>
      <View style={styles.screen}>
        <KeyboardAwareScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          bottomOffset={space.xl}
          contentContainerStyle={[
            styles.content,
            { paddingTop: header + space.md, paddingBottom: space.xxl },
          ]}
        >
          {state.changedElsewhere && !ended ? (
            <Banner tone="info" onDismiss={session.dismissChanged} dismissLabel={t('common.close')}>
              {t('quiz.changedElsewhere')}
            </Banner>
          ) : null}
          {timeUp && timeUp !== 'auto' && !ended ? (
            <Banner
              tone={
                timeUp === 'ending' || timeUp === 'asking'
                  ? 'info'
                  : timeUp === 'grace'
                    ? 'warning'
                    : 'error'
              }
              alert
            >
              {t(`quiz.timeUp.${timeUp}`, { time: format.time(session.submitBy ?? 0) })}
              {timeUp === 'offline' && attempt.overdue === 'gracePeriod'
                ? ` ${t('quiz.timeUp.thenSubmit')}`
                : null}
            </Banner>
          ) : null}
          {state.unsaved.length > 0 && !ended ? <UnsavedCard answers={state.unsaved} /> : null}
          {ended ? (
            <Result
              finished={ended}
              timeUp={timeUp === 'auto'}
              unsaved={state.unsaved}
              onLeave={leave}
            />
          ) : view === 'summary' ? (
            summary ? (
              <Summary summary={summary} open={attempt.sequential || toSubmit ? null : go} />
            ) : (
              <Text style={[type.bodyL, styles.ink]}>
                {timeUp === 'grace' ? t('quiz.submit.unknown') : closing}
              </Text>
            )
          ) : (
            <>
              {secure ? (
                <View style={styles.secure}>
                  <Icon name="lock" size={18} color={color.onSurfaceVariant} />
                  <Text style={[type.bodyS, styles.muted, styles.flex]}>
                    {t('quiz.secure.line')}
                  </Text>
                </View>
              ) : null}
              <Swipe enabled={!attempt.sequential && busy === null} onSwipe={swipe}>
                <Steps step={String(page)} direction={direction}>
                  <View style={styles.questions}>
                    {questions.map((question) => (
                      <QuizQuestion
                        key={question.slot}
                        attemptId={attempt.id}
                        question={question}
                        draft={state.drafts.get(question.slot) ?? {}}
                        onDraft={(draft) => session.setDraft(question.slot, draft)}
                        onUseMine={
                          state.aside.has(question.slot)
                            ? () => session.useAside(question.slot)
                            : null
                        }
                        locked={locked}
                        refused={refused.has(question.slot)}
                        busy={checking === question.slot}
                        uploading={uploading.has(question.slot)}
                        courseId={quiz.courseId}
                        onFlag={(flagged) =>
                          void session.flag(question.slot, flagged).catch(() => {
                            snackbar(t('quiz.actionFailed'))
                          })
                        }
                        onCheck={() =>
                          void check(question.slot, () => session.check(question.slot))
                        }
                        onTryAgain={() =>
                          void check(question.slot, () => session.tryAgain(question.slot))
                        }
                        onAttach={(keep, files) =>
                          about(
                            () => session.attach(question.slot, keep, files),
                            files.length > 0 ? t('quiz.essay.tooLate') : closing,
                          )
                        }
                      />
                    ))}
                  </View>
                </Steps>
              </Swipe>
            </>
          )}
        </KeyboardAwareScrollView>

        {ended ? null : (
          <View style={[styles.foot, { paddingBottom: insets.bottom + space.sm }]}>
            {view === 'summary' ? (
              <>
                {attempt.state === 'inProgress' ? (
                  <Button
                    label={t('quiz.summary.back')}
                    variant="text"
                    onPress={() => setView('questions')}
                  />
                ) : (
                  <View />
                )}
                <Button
                  label={t('quiz.submitAll')}
                  icon="send"
                  disabled={noMore || !online}
                  onPress={() => {
                    setNotSubmitted(null)
                    setSubmitting(1)
                  }}
                />
              </>
            ) : (
              <>
                {attempt.sequential ? (
                  <Text style={[type.labelL, styles.muted]}>
                    {t('quiz.pageOf', { page: page + 1, count: attempt.pageCount })}
                  </Text>
                ) : (
                  <IconButton
                    icon="arrowBack"
                    variant="tonal"
                    label={t('quiz.previous')}
                    disabled={page === 0 || busy !== null || !canOpen(page - 1)}
                    onPress={() => go(page - 1)}
                  />
                )}
                {attempt.sequential ? null : (
                  <Button
                    label={t('quiz.pageOf', { page: page + 1, count: attempt.pageCount })}
                    variant="text"
                    icon="apps"
                    onPress={openMap}
                  />
                )}
                {busy === 'page' ? (
                  <View style={styles.busy}>
                    <LoadingIndicator size={28} contained={false} tint={color.primary} />
                  </View>
                ) : last || toSubmit ? (
                  <Button
                    label={t('quiz.finish')}
                    loading={busy === 'summary'}
                    disabled={busy !== null || !online || noMore}
                    onPress={openSummary}
                  />
                ) : (
                  <Button
                    label={canNext ? t('quiz.next') : t('forum.needsConnection')}
                    icon="arrowForward"
                    disabled={busy !== null || locked || !canNext}
                    onPress={() =>
                      !attempt.sequential
                        ? go(page + 1)
                        : // An answer that isn't taken goes missing with the page: always asked.
                          dontAsk && !refusedHere
                          ? moveOn()
                          : setMoving(true)
                    }
                  />
                )}
              </>
            )}
          </View>
        )}

        <View
          style={styles.header}
          onLayout={(e) => setHeader(e.nativeEvent.layout.height)}
          pointerEvents="box-none"
        >
          <View style={{ height: insets.top + BAR }}>
            <TopAppBar
              title={quiz.name}
              onBack={back}
              backLabel={t('quiz.leave')}
              actions={ended ? null : <TimeLeft session={session} state={state} />}
            />
          </View>
          {ended ? null : <Status session={session} state={state} online={online} />}
        </View>

        <Sheet open={map} onClose={() => setMap(false)} closeLabel={t('common.close')}>
          <QuestionMap
            state={state}
            summary={summary}
            canOpen={canOpen}
            onOpen={go}
            onFinish={online ? openSummary : null}
            busy={busy === 'summary'}
          />
        </Sheet>

        <Dialog
          open={moving}
          onClose={() => setMoving(false)}
          title={t('quiz.sequential.title')}
          icon="arrowForward"
          actions={
            <>
              <Button
                label={t('quiz.sequential.stay')}
                variant="text"
                onPress={() => setMoving(false)}
              />
              <Button label={t('quiz.sequential.goOn')} variant="text" onPress={moveOn} />
            </>
          }
        >
          <View style={styles.ask}>
            <Text style={[type.bodyM, styles.muted]}>
              {[
                t('quiz.sequential.confirm', {
                  number:
                    questions.find((q) => q.type !== 'description')?.number ?? String(page + 1),
                }),
                openHere ? t('quiz.sequential.unanswered') : null,
                refusedHere ? t('quiz.refused.goOn') : null,
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
            <View style={styles.askRow}>
              <SwitchRow
                label={t('quiz.sequential.dontAsk')}
                checked={dontAsk}
                onChange={setDontAsk}
              />
            </View>
          </View>
        </Dialog>

        <Dialog
          open={submitting > 0 && !ended}
          onClose={() => setSubmitting(0)}
          busy={busy === 'submit'}
          title={t(submitting === 2 ? 'quiz.submit.finalTitle' : 'quiz.submit.title')}
          icon="send"
          actions={
            <>
              <Button
                label={t('forms.cancel')}
                variant="text"
                disabled={busy === 'submit'}
                onPress={() => setSubmitting(0)}
              />
              <Button
                label={t(submitting === 2 ? 'quiz.submit.submit' : 'quiz.submit.continue')}
                variant="text"
                loading={busy === 'submit'}
                onPress={() => {
                  if (submitting === 2) return void submit()
                  setSubmitting(2)
                  session.askFinish()
                }}
              />
            </>
          }
        >
          {submitting === 2
            ? (notSubmitted ?? t('quiz.submit.final'))
            : [
                !summary
                  ? t('quiz.submit.unknown')
                  : summary.notAnswered > 0
                    ? t('quiz.submit.unanswered', { count: summary.notAnswered })
                    : t('quiz.submit.allAnswered'),
                notTaken.length > 0
                  ? t('quiz.submit.notTaken', {
                      count: notTaken.length,
                      numbers: notTaken.join(', '),
                    })
                  : null,
              ]
                .filter(Boolean)
                .join(' ')}
        </Dialog>

        <Dialog
          open={leaving}
          onClose={() => setLeaving(false)}
          title={t('quiz.leaveAsk.title')}
          icon="hourglassTop"
          actions={
            <>
              <Button label={t('quiz.leaveAsk.leave')} variant="text" onPress={leave} />
              <Button
                label={t('quiz.leaveAsk.stay')}
                variant="text"
                onPress={() => setLeaving(false)}
              />
            </>
          }
        >
          {[
            t(attempt.timed ? 'quiz.leaveAsk.timed' : 'quiz.leaveAsk.runs'),
            t(state.waiting.size > 0 ? 'quiz.leaveAsk.waiting' : 'quiz.leaveAsk.saved'),
            t('quiz.leaveAsk.back'),
          ].join(' ')}
        </Dialog>
      </View>
    </SecureContext.Provider>
  )
}

/** Where the quiz lets the student go anywhere, a swipe turns the page too. */
function Swipe({
  enabled,
  onSwipe,
  children,
}: {
  enabled: boolean
  onSwipe: (forward: boolean) => void
  children: ReactNode
}) {
  const pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(enabled)
    .activeOffsetX([-24, 24])
    .failOffsetY([-16, 16])
    .onEnd(({ translationX, velocityX }) => {
      if (Math.abs(translationX) > 80 || Math.abs(velocityX) > 600) onSwipe(translationX < 0)
    })
  return (
    <GestureDetector gesture={pan}>
      <View style={styles.swipe}>{children}</View>
    </GestureDetector>
  )
}

const LAST_MINUTE = 60_000

/** What is left of its time, in the bar: only when it is timed, or ends within the hour. */
function useLeft(session: AttemptSession, state: AttemptState) {
  const { endsAt } = session
  const told = useSeconds(endsAt !== null)
  if (endsAt === null) return null
  const left = session.leftAt(told)
  const timed = state.attempt.timed || state.timeUp === 'grace'
  return countsDown({ endsAt: left, timed }, 0) ? left : null
}

function TimeLeft({ session, state }: { session: AttemptSession; state: AttemptState }) {
  const { t } = useTranslation()
  const spoken = useLeftSpoken()
  const left = useLeft(session, state)
  // Said twice only: 5 minutes left, 1 minute left.
  const said = useRef(new Set<number>())
  const mark =
    left === null || left === 0 ? null : left <= LAST_MINUTE ? 1 : left <= 300_000 ? 5 : null
  useEffect(() => {
    if (mark === null || said.current.has(mark)) return
    const first = said.current.size === 0 && mark === 5
    said.current.add(mark)
    if (mark === 1 || first) {
      AccessibilityInfo.announceForAccessibility(
        t(mark === 1 ? 'quiz.oneMinute' : 'quiz.fiveMinutes'),
      )
      haptic('selection')
    }
  }, [mark, t])
  if (left === null) return null
  return (
    <Text
      style={[type.titleM, styles.time, { color: left <= LAST_MINUTE ? color.error : color.live }]}
      accessibilityLabel={spoken(left)}
      maxFontSizeMultiplier={1.3}
    >
      {countdown(left)}
    </Text>
  )
}

/** Under the bar: how much of the time is used, and whether the answers are on Campus Virtual. */
function Status({
  session,
  state,
  online,
}: {
  session: AttemptSession
  state: AttemptState
  online: boolean
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const spoken = useLeftSpoken()
  const left = useLeft(session, state)
  const { startedAt } = state.attempt
  // From its own start: the teacher can give one student more time than the quiz's limit.
  const span =
    state.timeUp === 'grace'
      ? (session.quiz.rules.graceSeconds ?? 0) * 1000
      : session.endsAt !== null && startedAt
        ? session.endsAt - Date.parse(startedAt)
        : 0
  const { save, refused } = state
  const waiting = state.waiting.size - refused.size
  const words = !online
    ? t(waiting > 0 ? 'quiz.offlineSave' : 'quiz.offline')
    : save.kind === 'saving'
      ? t('quiz.saving')
      : save.kind === 'failed'
        ? t('quiz.saveFailed')
        : waiting > 0
          ? t(session.closing ? 'quiz.goesAtEnd' : 'quiz.notSavedYet')
          : refused.size > 0
            ? t('quiz.refused.count', { count: refused.size })
            : save.kind === 'saved' && save.at !== null
              ? t('quiz.saved', { time: format.time(save.at) })
              : t('quiz.savedOnCv')
  return (
    <View style={styles.status}>
      {left !== null && span ? (
        <WavyProgress
          value={Math.min(1, Math.max(0, 1 - left / span))}
          label={t('quiz.timeUsed')}
          valueText={spoken(left)}
          tint={left <= LAST_MINUTE ? color.error : color.live}
          track={color.surfaceContainerHighest}
        />
      ) : null}
      <View style={styles.saved}>
        <Text
          style={[
            type.bodyS,
            styles.flex,
            online && (save.kind === 'failed' || (waiting === 0 && refused.size > 0))
              ? styles.error
              : styles.muted,
          ]}
        >
          {words}
        </Text>
        {save.kind === 'failed' && online ? (
          <Button
            label={t('activity.retry')}
            variant="text"
            size="sm"
            onPress={() => void session.flush()}
          />
        ) : null}
      </View>
    </View>
  )
}

/** Every question as a tile: answered, flagged, the ones on this page. */
function QuestionMap({
  state,
  summary,
  canOpen,
  onOpen,
  onFinish,
  busy,
}: {
  state: AttemptState
  summary: AttemptSummary | null
  canOpen: (page: number) => boolean
  onOpen: (page: number) => void
  /** Null without a connection. */
  onFinish: (() => void) | null
  busy: boolean
}) {
  const { t } = useTranslation()
  const known = summary?.questions ?? [...state.questions.values()]
  return (
    <SheetScrollView contentContainerStyle={styles.map}>
      <Text style={[type.titleL, styles.ink]} accessibilityRole="header">
        {t('quiz.map')}
      </Text>
      <View style={styles.tiles}>
        {known
          .filter((item) => item.type !== 'description')
          .map((item) => {
            const here = state.questions.get(item.slot)
            const done = here
              ? isAnswered(here, state.drafts.get(here.slot) ?? {})
              : item.state !== 'notAnswered'
            const flagged = here?.flagged ?? item.flagged
            const current = item.page === state.page
            const disabled = item.blockedByPrevious || !canOpen(item.page)
            return (
              <Pressable
                key={item.slot}
                accessibilityRole="button"
                accessibilityState={{ selected: current, disabled }}
                accessibilityLabel={[
                  t('quiz.question', { number: item.number }),
                  t(done ? 'quiz.mapAnswered' : 'quiz.state.notAnswered'),
                  flagged ? t('quiz.mapFlagged') : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                disabled={disabled}
                onPress={() => onOpen(item.page)}
                style={({ pressed }) => [
                  styles.tile,
                  done && styles.tileDone,
                  current && styles.tileHere,
                  disabled && styles.off,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    type.labelL,
                    { color: done ? color.onSecondaryContainer : color.onSurface },
                  ]}
                >
                  {item.number}
                </Text>
                {flagged ? <View style={styles.flag} /> : null}
              </Pressable>
            )
          })}
      </View>
      <Button
        label={t('quiz.finish')}
        variant="tonal"
        loading={busy}
        disabled={!onFinish}
        onPress={() => onFinish?.()}
      />
    </SheetScrollView>
  )
}

/** Before handing in: every question and how it stands. */
function Summary({
  summary,
  open,
}: {
  summary: AttemptSummary
  /** Goes to a question's page; null when the student can't go back. */
  open: ((page: number) => void) | null
}) {
  const { t } = useTranslation()
  return (
    <>
      <View style={styles.titles}>
        <Text style={[type.titleL, styles.ink]} accessibilityRole="header">
          {t('quiz.summary.title')}
        </Text>
        <Text style={[type.bodyM, styles.muted]}>
          {[
            summary.notAnswered > 0
              ? t('quiz.summary.notAnswered', { count: summary.notAnswered })
              : t('quiz.summary.allAnswered'),
            summary.flagged > 0 ? t('quiz.summary.flagged', { count: summary.flagged }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <List>
        {summary.questions
          .filter((item) => item.type !== 'description')
          .map((item) => {
            const look = STATE_LOOK[item.state]
            return (
              <ListItem
                key={item.slot}
                headline={t('quiz.question', { number: item.number })}
                supporting={[
                  t(`quiz.state.${item.state}`),
                  item.flagged ? t('quiz.mapFlagged') : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                trailing={<Icon name={look.icon} size={20} color={look.tint} />}
                onPress={open ? () => open(item.page) : undefined}
              />
            )
          })}
      </List>
    </>
  )
}

/** Handed in: the grade, or when it comes, and the review when it is open. */
function Result({
  finished,
  timeUp,
  unsaved,
  onLeave,
}: {
  finished: Finished
  timeUp: boolean
  unsaved: SaidAnswer[]
  onLeave: () => void
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const { quiz, attemptId, state } = finished
  const attempt = quiz.attempts.find((a) => a.id === attemptId)
  const grade =
    attempt?.grade != null && quiz.maxGrade !== null
      ? t('quiz.gradeOf', { grade: num(attempt.grade), max: num(quiz.maxGrade) })
      : null
  return (
    <>
      <View style={styles.result} accessibilityLiveRegion="polite">
        {state === 'abandoned' ? (
          <Text style={[type.titleM, styles.ink]}>{t('quiz.timeUp.abandon')}</Text>
        ) : (
          <>
            {unsaved.length > 0 ? (
              <Icon name="warning" size={40} color={color.live} />
            ) : (
              <DrawnCheck />
            )}
            {grade ? <Text style={[type.displayS, styles.ink]}>{grade}</Text> : null}
            <Text style={[type.bodyL, styles.ink]}>
              {unsaved.length > 0
                ? t('quiz.result.withoutSome')
                : timeUp
                  ? t('quiz.timeUp.auto')
                  : grade
                    ? t('quiz.result.submitted')
                    : t('quiz.result.pending')}
            </Text>
          </>
        )}
        <View style={styles.after}>
          {attempt && attempt.state === 'finished' && attempt.reviewAvailable !== false ? (
            <Button
              label={t('quiz.review.open')}
              icon="rateReview"
              variant="tonal"
              onPress={() =>
                router.replace({
                  pathname: '/quiz/[cmid]/review/[attemptId]',
                  params: { cmid: String(quiz.cmid), attemptId: String(attemptId) },
                })
              }
            />
          ) : null}
          <Button label={t('quiz.backToQuiz')} variant="text" onPress={onLeave} />
        </View>
      </View>
      {unsaved.length > 0 ? <UnsavedCard answers={unsaved} /> : null}
    </>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  header: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    backgroundColor: color.surfaceContainer,
  },
  status: { gap: space.xs, paddingHorizontal: space.lg, paddingVertical: space.xs },
  saved: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 20 },
  time: { fontVariant: ['tabular-nums'], paddingHorizontal: space.md },
  content: { flexGrow: 1, gap: space.lg, paddingHorizontal: space.lg },
  secure: { flexDirection: 'row', gap: space.sm },
  // As tall as the screen's middle, so a short page can be swiped below its question too.
  swipe: { flexGrow: 1 },
  questions: { gap: space.lg },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingTop: space.sm,
    paddingHorizontal: space.lg,
    backgroundColor: color.surfaceContainer,
  },
  busy: { width: 88, alignItems: 'center' },
  ask: { gap: space.md },
  askRow: { borderRadius: radius.lg, overflow: 'hidden' },
  map: { gap: space.lg, padding: space.lg, paddingTop: space.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    minWidth: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: color.surfaceContainerHighest,
  },
  tileDone: { backgroundColor: color.secondaryContainer },
  tileHere: { borderColor: color.primary },
  flag: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: color.tertiary,
  },
  pressed: { opacity: 0.8 },
  off: { opacity: 0.38 },
  titles: { gap: space.xs },
  result: {
    alignItems: 'flex-start',
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  after: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.sm },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
})
