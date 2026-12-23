import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AccessibilityInfo, Linking, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { moodleText } from '@/activity/html'
import { ApiError, campusVirtualRefused, fateOf, problemType } from '@/api/client'
import { leftUntold, sendOnce, type Look } from '@/api/once'
import { useCanSend } from '@/campusVirtual/access'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { KeyboardScroll, type KeyboardScrollRef } from '@/components/KeyboardScroll'
import { Text } from '@/components/Text'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { haptic } from '@/design/haptics'
import { color, space, type } from '@/theme'

import { changeKept, dropAnswers, keepAnswers, useKept } from './kept'
import { without, type Problem } from './QuestionCard'
import { useBack } from './useBack'

export type Drafts<D> = Record<number, D>
export type Move = 'next' | 'previous'

/** A page of questions Campus Virtual hands out one at a time. */
export interface AnswerPage {
  page: number
  hasNext: boolean
  hasPrevious: boolean
  /** Not a page of questions: an answer skipped the rest, and it is sent from here. */
  end?: boolean
}

/** What a questionnaire and a feedback do differently. */
export interface Answerable<P extends AnswerPage, D> {
  /** What it is, for a send without an answer (`sendOnce`) and the page kept from it (`kept.ts`). */
  key: string
  read: (page: number, signal?: AbortSignal) => Promise<P>
  /** What the page holds already. */
  drafts: (page: P) => Drafts<D>
  /** The required questions left without an answer. */
  missing: (page: P, drafts: Drafts<D>) => number[]
  /** Saves the page and moves: the page moved to. */
  save: (page: P, drafts: Drafts<D>, move: Move) => Promise<P>
  /** Saves the last page and sends it all, for good. */
  send: (page: P, drafts: Drafts<D>) => Promise<unknown>
  /** Whether a send without an answer arrived. */
  look: Look<unknown>
  /** Campus Virtual takes no answers any more, as last read. */
  closed: () => boolean
  /** It was sent, and Campus Virtual shows something else than what was. */
  differs?: () => boolean
  /** Campus Virtual shows them to the student afterwards. */
  readable: boolean
  questions: (page: P) => number[]
  render: (
    page: P,
    question: number,
    field: {
      draft: D | undefined
      onDraft: (draft: D) => void
      problem: Problem | null
      disabled: boolean
    },
  ) => ReactNode
  notice?: (page: P) => string | null
  /** The question Campus Virtual means by a number in its own words ("#7"). */
  numbered?: (page: P, number: string) => number | null
}

/**
 * Answering a page at a time (`courses-ux/03` §3.11; the web's `Answering`): the page's questions,
 * then Previous and Next, or Send on the last page. Each move saves the page on Campus Virtual, so
 * nothing is saved while typing and the page says so. What's wrong is marked on its question, and
 * the answers stay. Sending can't be undone: it asks twice. Leaving with changes asks first. What
 * was sent stays on the phone until it is known to have arrived (`kept.ts`).
 */
export function PagedAnswering<P extends AnswerPage, D>({
  title,
  cvUrl,
  start,
  kind,
  onLeave,
  onSent,
}: {
  title: string
  cvUrl: string
  start: P
  kind: Answerable<P, D>
  onLeave: () => void
  onSent: () => void
}) {
  // Every page starts from what it holds: a form of its own.
  const [at, setAt] = useState<{ page: P; n: number; note: string | null }>({
    page: start,
    n: 0,
    note: null,
  })
  return (
    <PageForm
      key={at.n}
      title={title}
      cvUrl={cvUrl}
      page={at.page}
      arrived={at.n > 0}
      kind={kind}
      note={at.note}
      onPage={(page, note = null) => setAt((was) => ({ page, n: was.n + 1, note }))}
      onLeave={onLeave}
      onSent={onSent}
    />
  )
}

function PageForm<P extends AnswerPage, D>({
  title,
  cvUrl,
  page,
  arrived,
  note,
  kind,
  onPage,
  onLeave,
  onSent,
}: {
  title: string
  cvUrl: string
  page: P
  /** Not the page it opened on: said to TalkBack. */
  arrived: boolean
  /** Why it came to this page by itself. */
  note: string | null
  kind: Answerable<P, D>
  onPage: (page: P, note?: string | null) => void
  onLeave: () => void
  onSent: () => void
}) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const online = useCanSend()
  const bar = useAppBarScroll()
  // Sent before without having arrived: the page starts from those answers.
  const kept = useKept<P, D>(kind.key)
  const unsent = kept !== null && kept.page.page === page.page
  const [initial] = useState(() =>
    unsent
      ? Object.fromEntries(
          kind.questions(page).flatMap((id) => (kept.drafts[id] ? [[id, kept.drafts[id]]] : [])),
        )
      : kind.drafts(page),
  )
  const [drafts, setDrafts] = useState(initial)
  const [problems, setProblems] = useState<Record<number, Problem>>({})
  const [failure, setFailure] = useState<string | null>(
    () =>
      note ??
      (unsent ? t(leftUntold(kind.key) ? 'forms.notSent.untold' : 'forms.notSentKept') : null),
  )
  /** Nothing went wrong just now: it was so when the page opened. */
  const [calm, setCalm] = useState(true)
  /** Sent without an answer, and Campus Virtual doesn't show whether it is there. */
  const [untold, setUntold] = useState(() => leftUntold(kind.key))
  /** Moodle would send it all after this page, though it said there was a next one. */
  const [lastHere, setLastHere] = useState(false)
  const [busy, setBusy] = useState<Move | 'send' | null>(null)
  const [step, setStep] = useState<0 | 1 | 2>(0)
  /** Sent, no answer, and being looked for. */
  const [looking, setLooking] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const scroll = useRef<KeyboardScrollRef>(null)
  const listY = useRef(0)
  const places = useRef(new Map<number, number>())

  const dirty = JSON.stringify(drafts) !== JSON.stringify(initial)
  const last = !page.hasNext || lastHere
  const back = () => {
    if (busy) return
    if (dirty || unsent) setLeaving(true)
    else onLeave()
  }
  useBack(back)

  const fail = (text: string) => {
    haptic('reject')
    setCalm(false)
    setFailure(text)
    scroll.current?.scrollTo({ y: 0, animated: true })
  }
  /** Marks what's wrong, says how many, and goes to the first one. */
  const show = (found: Record<number, Problem>) => {
    haptic('reject')
    setProblems(found)
    const ids = kind.questions(page).filter((id) => found[id])
    AccessibilityInfo.announceForAccessibility(t('forms.problems', { count: ids.length }))
    const y = places.current.get(ids[0] ?? -1)
    if (y !== undefined)
      scroll.current?.scrollTo({
        // Clear of the app bar, which the content runs under.
        y: Math.max(0, listY.current + y - insets.top - BAR - space.sm),
        animated: true,
      })
  }
  /** The API checks this first too; asked here so nothing is sent for it. */
  const complete = () => {
    setFailure(null)
    const missing = kind.missing(page, drafts)
    if (missing.length === 0) return true
    show(Object.fromEntries(missing.map((id) => [id, 'required' as const])))
    return false
  }

  const refused = (error: unknown, doing: Move | 'send') => {
    const known =
      error instanceof ApiError && (error.status < 500 || campusVirtualRefused(error))
        ? error
        : null
    const body = (known?.body ?? {}) as {
      inputProblems?: { kind?: string; questionId?: number | null }[]
      reasons?: string[]
      detail?: string
    }
    if (known?.type === 'campus-virtual-invalid-input') {
      const found: Record<number, Problem> = {}
      for (const { kind: what, questionId } of body.inputProblems ?? [])
        if (questionId != null)
          found[questionId] = what === 'required' || what === 'tooLong' ? what : 'answer'
      if (Object.keys(found).length > 0) return show(found)
    }
    if (known?.type === 'campus-virtual-not-allowed' && doing === 'next') {
      setLastHere(true)
      return fail(t('forms.lastHere'))
    }
    if (known?.type === 'campus-virtual-write-refused') {
      const reason = (body.reasons ?? []).map(moodleText).join(' ')
      // Its words name the questions by number only: they're marked too.
      const named = [...reason.matchAll(/#(\d+)/g)]
        .map(([, number]) => kind.numbered?.(page, number!) ?? null)
        .filter((id) => id !== null)
      setProblems(Object.fromEntries(named.map((id) => [id, 'answer' as const])))
      return fail(reason ? t('forms.refused', { reason }) : t('forms.refusedNoWords'))
    }
    fail(known && body.detail ? moodleText(body.detail) : t('forms.saveFailed'))
  }

  const move = async (direction: Move) => {
    if (direction === 'next' && !complete()) return
    setFailure(null)
    setBusy(direction)
    try {
      const next = await kind.save(page, drafts, direction)
      if (unsent) dropAnswers(kind.key)
      onPage(next)
    } catch (error) {
      // Saved, but the page it moves to couldn't be read: the same move again does no harm.
      if (fateOf(error) === 'made') fail(t('forms.savedNotLoaded'))
      else refused(error, direction)
      setBusy(null)
    }
  }

  const send = async () => {
    setBusy('send')
    try {
      const sent = await sendOnce(
        kind.key,
        JSON.stringify(drafts),
        kind.look,
        (before) => {
          const what = JSON.stringify(drafts)
          keepAnswers(kind.key, { name: title, page, drafts, what, before })
          return kind.send(page, drafts)
        },
        () => setLooking(true),
      )
      if (sent === 'done' || sent === 'earlier') dropAnswers(kind.key)
      if (sent === 'done') {
        setStep(0)
        return onSent()
      }
      // Its own screen says so, with what they had answered.
      if ((sent === 'missing' || sent === 'untold') && kind.closed()) {
        haptic('reject')
        setStep(0)
        return onLeave()
      }
      setUntold(sent === 'untold')
      fail(t(`forms.notSent.${sent}`))
    } catch (error) {
      setUntold(false)
      // An answer changed on another device, and the last page applies after all.
      const last =
        page.end && problemType(error) === 'campus-virtual-not-allowed'
          ? await kind.read(page.page - 1).catch(() => null)
          : null
      if (last) {
        haptic('reject')
        dropAnswers(kind.key)
        return onPage(last, t('forms.endChanged'))
      }
      refused(error, 'send')
    }
    setLooking(false)
    setBusy(null)
    setStep(0)
  }

  const notice = kind.notice?.(page) ?? null
  return (
    <View style={styles.screen}>
      <KeyboardScroll
        ref={scroll}
        onScroll={bar.onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        bottomOffset={space.xl}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + BAR + space.sm, paddingBottom: insets.bottom + space.xxl },
        ]}
      >
        {page.hasPrevious || page.hasNext ? (
          <Text
            style={[type.titleL, styles.ink]}
            accessibilityRole="header"
            accessibilityLiveRegion={arrived ? 'polite' : 'none'}
          >
            {page.end ? t('forms.end') : t('forms.page', { page: page.page })}
          </Text>
        ) : null}
        {notice ? <Banner tone="info">{notice}</Banner> : null}
        {failure ? (
          <Banner
            tone={lastHere ? 'info' : calm ? 'warning' : 'error'}
            action={
              untold ? (
                <Button
                  label={t('activity.openOnCv')}
                  icon="openInNew"
                  variant="text"
                  onPress={() => void Linking.openURL(cvUrl).catch(() => undefined)}
                />
              ) : undefined
            }
          >
            {failure}
          </Banner>
        ) : null}
        <View
          style={styles.list}
          onLayout={(e) => {
            listY.current = e.nativeEvent.layout.y
          }}
        >
          {kind.questions(page).map((id) => (
            <View
              key={id}
              onLayout={(e) => {
                places.current.set(id, e.nativeEvent.layout.y)
              }}
            >
              {kind.render(page, id, {
                draft: drafts[id],
                onDraft: (draft) => {
                  const next = { ...drafts, [id]: draft }
                  setDrafts(next)
                  if (unsent) changeKept(kind.key, next)
                  setProblems((all) => without(all, id))
                },
                problem: problems[id] ?? null,
                disabled: busy !== null,
              })}
            </View>
          ))}
        </View>
        {page.hasNext || page.hasPrevious ? (
          <Text style={[page.end ? type.bodyM : type.bodyS, styles.muted]}>
            {t(page.end ? 'forms.endAbout' : 'forms.savedOnMove')}
          </Text>
        ) : null}
        <View style={styles.moves}>
          {page.hasPrevious ? (
            <Button
              label={t('forms.previous')}
              icon="arrowBack"
              variant="tonal"
              loading={busy === 'previous'}
              disabled={busy !== null || !online}
              onPress={() => void move('previous')}
            />
          ) : (
            <View />
          )}
          {last ? (
            <Button
              label={online ? t('forms.send') : t('forum.needsConnection')}
              icon="send"
              disabled={busy !== null || !online}
              onPress={() => {
                if (complete()) setStep(1)
              }}
            />
          ) : (
            <Button
              label={online ? t('forms.next') : t('forum.needsConnection')}
              icon="arrowForward"
              loading={busy === 'next'}
              disabled={busy !== null || !online}
              onPress={() => void move('next')}
            />
          )}
        </View>
      </KeyboardScroll>
      <TopAppBar title={title} scrollY={bar.scrollY} onBack={back} backLabel={t('nav.back')} />

      <Dialog
        open={step > 0}
        onClose={() => setStep(0)}
        busy={busy !== null}
        icon="send"
        title={t(step === 2 ? 'forms.sendStep.finalTitle' : 'forms.sendStep.title')}
        actions={
          <>
            <Button
              label={t('forms.cancel')}
              variant="text"
              disabled={busy !== null}
              onPress={() => setStep(0)}
            />
            <Button
              label={t(step === 2 ? 'forms.send' : 'forms.continue')}
              variant="text"
              loading={busy === 'send'}
              onPress={() => {
                if (step === 1) setStep(2)
                else void send()
              }}
            />
          </>
        }
      >
        {looking
          ? t('forms.looking')
          : step === 2
            ? [
                t(kind.readable ? 'forms.sendStep.final' : 'forms.sendStep.finalHidden'),
                untold ? t('forms.sendStep.twice') : null,
              ]
                .filter(Boolean)
                .join(' ')
            : t('forms.sendStep.body')}
      </Dialog>
      <Dialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t('forms.leave.title')}
        actions={
          <>
            <Button
              label={t('forms.leave.stay')}
              variant="text"
              onPress={() => setLeaving(false)}
            />
            <Button label={t('forms.leave.leave')} variant="textDanger" onPress={onLeave} />
          </>
        }
      >
        {t(
          unsent
            ? 'forms.leave.bodyKept'
            : page.hasNext || page.hasPrevious
              ? 'forms.leave.body'
              : 'forms.leave.bodyOnePage',
        )}
      </Dialog>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { gap: space.lg, paddingHorizontal: space.lg },
  list: { gap: space.md },
  moves: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
