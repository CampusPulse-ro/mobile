import { onlineManager } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

import { ApiError, mayHaveHappened } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import type { PickedFile } from '@/campusVirtual/api'

import { quizKey, type Quiz } from '../api'
import {
  checkQuestion,
  finishAttempt,
  flagQuestion,
  keepQuiz,
  moveForward,
  problemOf,
  readPage,
  readQuiz,
  readSummary,
  saveAnswers,
  saveAttachments,
  startAttempt,
  tryAgain,
  type AttemptInfo,
  type AttemptPage,
  type AttemptSummary,
  type AttemptUpdate,
  type Finished,
  type Question,
} from './api'
import {
  answerOf,
  baseOf,
  draftOf,
  isAnswered,
  saidIn,
  sameAnswer,
  standingOf,
  type Base,
  type Draft,
} from './draft'
import {
  keepUnsaved,
  keepWaiting,
  notRunning,
  readWaiting,
  runningQuizzes,
  setRunning,
  type KeptAnswer,
  type RunningQuiz,
  type SaidAnswer,
} from './kept'

/** Saved this long after the last change, and every minute while something waits. */
const SAVE_AFTER = 3000
const SAVE_EVERY = 60_000
/**
 * The last save before the end, and none starts after it: a save reads the attempt, and a read once
 * the time has passed ends it on Campus Virtual before the last answers are in. What is typed after
 * it goes with the end itself.
 */
const LAST_SAVE = 10_000
/** At the end, a save that is still on its way gets this long to arrive first. */
const SAVE_ARRIVES = 1000
/** A final button counts only once it has been on screen this long: a double tap isn't an answer. */
export const STEADY = 500

const CHANGED = 'campus-virtual-quiz-changed'
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export interface AttemptState {
  attempt: AttemptInfo
  page: number
  nextPage: number | null
  /** Every question read so far, by its slot. */
  questions: ReadonlyMap<number, Question>
  /** The pages read so far: their slots, and the page after each. */
  pages: ReadonlyMap<number, { slots: number[]; next: number | null }>
  drafts: ReadonlyMap<number, Draft>
  /** Changed here, not on Campus Virtual yet. */
  waiting: ReadonlySet<number>
  /** Of those, the ones Campus Virtual doesn't take: not sent again until the student changes them. */
  refused: ReadonlySet<number>
  save: { kind: 'saved'; at: number | null } | { kind: 'saving' | 'offline' | 'failed' }
  /** The server's clock minus this phone's: the attempt is timed by the server's. */
  offset: number
  /** An answer was changed somewhere else, and that one is shown now. */
  changedElsewhere: boolean
  /** The student's own answers that a newer one from elsewhere replaced: theirs to use again. */
  aside: ReadonlyMap<number, Draft>
  /** Essays whose files are on their way. */
  uploading: ReadonlySet<number>
  /**
   * Its time ran out: being handed in, handed in by the quiz, time left to hand it in, too late, or
   * no internet to ask.
   */
  timeUp: 'ending' | 'auto' | 'grace' | 'abandon' | 'offline' | null
  /** Answers that may not have got in before the time ran out. */
  unsaved: SaidAnswer[]
  /** It is over, here or elsewhere. */
  ended: Finished | null
}

const pageOf = (read: AttemptPage) => ({
  slots: read.questions.map((q) => q.slot),
  next: read.nextPage,
})
const without = (from: ReadonlySet<number>, ...slots: number[]) =>
  new Set([...from].filter((slot) => !slots.includes(slot)))

/**
 * An attempt in progress (`mobile-d/05` §5.1; the web's `useAttempt`), outside any screen: the
 * student can go elsewhere in the app, and it goes on saving and ends on time. Tested in
 * `tests/quiz/session.test.ts`.
 *
 * - Answers are saved 3 s after a change, on a page change, when the app goes to the background and
 *   every minute while any waits. What waits is kept on the phone too, with what it was based on.
 * - An answer that is newer elsewhere is never overwritten: it is shown, and the student's own is
 *   put aside for them (`standingOf`). One Campus Virtual doesn't take holds up no other.
 * - What can't be undone (the next page of a sequential quiz, handing in) happens once, whatever is
 *   pressed twice.
 * - The server's clock times it. At the end the last answers go with the end itself, and whatever
 *   may not have got in is said, and kept to read.
 * - Writes go one after the other, but an essay's files, which can take minutes, hold nothing up.
 */
export class AttemptSession {
  state: AttemptState
  private listeners = new Set<() => void>()
  /** The writes, one after the other. */
  private last: Promise<unknown> = Promise.resolve()
  /** What Campus Virtual had when a waiting answer was begun. */
  private bases = new Map<number, Base>()
  /** What was sent for a question without hearing back, oldest first. */
  private sent = new Map<number, Draft[]>()
  /** Kept answers in words, of questions that aren't read yet. */
  private keptSaid = new Map<number, SaidAnswer>()
  /** How many answers were replaced by newer ones from elsewhere. */
  private replaced = 0
  private saveTimer: ReturnType<typeof setTimeout> | undefined
  private keepTimer: ReturnType<typeof setTimeout> | undefined
  private lastSaveTimer: ReturnType<typeof setTimeout> | undefined
  private endTimer: ReturnType<typeof setTimeout> | undefined
  private every: ReturnType<typeof setInterval>
  private stops: (() => void)[]
  /** When this page came up, and when the last question before handing in was asked. */
  private shownAt = -Infinity
  private askedAt: number | null = null
  private moving = false
  private finishing = false
  private ending = false
  private disposed = false

  constructor(
    readonly quiz: Quiz,
    start: AttemptPage,
    kept: Record<number, KeptAnswer>,
  ) {
    const drafts = new Map<number, Draft>()
    const aside = new Map<number, Draft>()
    for (const [key, { draft, base, sent, said, aside: mine }] of Object.entries(kept)) {
      const slot = Number(key)
      if (mine) aside.set(slot, mine)
      if (!draft) continue
      drafts.set(slot, draft)
      if (base) this.bases.set(slot, base)
      if (sent) this.sent.set(slot, sent)
      if (said) this.keptSaid.set(slot, said)
    }
    this.state = {
      attempt: start.attempt,
      page: start.page,
      nextPage: start.nextPage,
      questions: new Map(),
      pages: new Map([[start.page, pageOf(start)]]),
      drafts,
      waiting: new Set(drafts.keys()),
      refused: new Set(),
      save: { kind: 'saved', at: null },
      offset: Date.parse(start.attempt.serverTime) - Date.now(),
      changedElsewhere: false,
      aside,
      uploading: new Set(),
      timeUp: null,
      unsaved: [],
      ended: null,
    }
    this.every = setInterval(() => {
      if (this.state.waiting.size > 0) void this.flush()
    }, SAVE_EVERY)
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') this.watchClock()
      else {
        clearTimeout(this.keepTimer)
        void this.keepNow()
      }
      void this.flush(next !== 'active')
    })
    this.stops = [
      () => app.remove(),
      onlineManager.subscribe((online) => {
        if (!online) return
        if (this.state.timeUp === 'offline') {
          this.set({ timeUp: null })
          void this.outOfTime()
        } else void this.flush()
      }),
    ]
    // The answers kept on the phone meet what Campus Virtual has now.
    this.take(start.attempt, start.questions)
    void this.keepNow()
    if (this.state.waiting.size > 0) void this.flush()
  }

  get cmid() {
    return this.quiz.cmid
  }
  get id() {
    return this.state.attempt.id
  }
  subscribe = (changed: () => void) => {
    this.listeners.add(changed)
    return () => void this.listeners.delete(changed)
  }
  snapshot = () => this.state

  private set(next: Partial<AttemptState>) {
    if (this.disposed) return
    this.state = { ...this.state, ...next }
    for (const changed of this.listeners) changed()
  }

  /** Stops everything, and writes nothing more on the phone: what waits stays as it was kept last. */
  dispose() {
    this.disposed = true
    clearTimeout(this.saveTimer)
    clearTimeout(this.keepTimer)
    clearTimeout(this.lastSaveTimer)
    clearTimeout(this.endTimer)
    clearInterval(this.every)
    for (const stop of this.stops) stop()
  }

  private queue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.last.then(job, job)
    this.last = run.catch(() => undefined)
    return run
  }

  // --- the clock ---

  /** When it ends, on the server's clock: its time limit or the quiz's closing, then the grace period. */
  get endsAt(): number | null {
    const { state, endsAt, graceEndsAt } = this.state.attempt
    const at = state === 'overdue' && graceEndsAt ? graceEndsAt : endsAt
    return at ? Date.parse(at) : null
  }

  /** How long until it ends, by the server's clock. */
  private get left() {
    return this.endsAt === null ? Infinity : this.endsAt - (Date.now() + this.state.offset)
  }

  /** Its time ran out, and it can only be handed in as it is. */
  private get inGrace() {
    return this.state.attempt.state === 'overdue'
  }

  /** From the end on nothing but the end itself goes to Campus Virtual: a read would end it first. */
  private get over() {
    return this.disposed || this.state.ended !== null || this.ending || this.left <= 0
  }

  private watchClock() {
    clearTimeout(this.lastSaveTimer)
    clearTimeout(this.endTimer)
    const { left } = this
    if (this.disposed || this.state.ended || this.ending || left > 2_147_000_000) return
    if (left <= 0 && (this.state.timeUp === 'offline' || this.state.timeUp === 'abandon')) return
    this.endTimer = setTimeout(() => void this.outOfTime(), Math.max(0, left))
    if (this.state.attempt.state === 'inProgress' && left > LAST_SAVE)
      this.lastSaveTimer = setTimeout(() => void this.flush(), left - LAST_SAVE)
  }

  /**
   * Time's up: locked, then ended as the quiz says (handed in, a grace period, or not counted), with
   * the answers that waited: Campus Virtual takes them for a minute after the end, unless something
   * reads the attempt first. It goes on trying for as long as there is a connection; asked again
   * after a lost answer, it says how it ended. When the teacher gave more time meanwhile, the
   * student goes on.
   */
  private async outOfTime() {
    if (this.ending || this.disposed || this.state.ended) return
    if (this.inGrace) {
      // The grace period ran out too.
      this.set({ timeUp: 'abandon' })
      this.tellRunning()
      return
    }
    this.ending = true
    clearTimeout(this.saveTimer)
    this.set({ timeUp: 'ending' })
    await Promise.race([this.last, wait(SAVE_ARRIVES)])
    /** An answer was refused: the attempt ends without them. */
    let bare = false
    for (let tries = 0; !this.disposed && !this.state.ended; tries++) {
      if (!onlineManager.isOnline()) {
        this.set({ timeUp: 'offline' })
        break
      }
      let pause = Math.min(15_000, 1000 * 2 ** tries)
      const slots = bare ? [] : this.sendable(true)
      try {
        const finished = await this.send(slots, { confirm: false, timeUp: true })
        if (this.disposed) break
        if (finished.state === 'overdue') {
          this.arrived(slots, finished)
          await this.startGrace()
          break
        }
        if (finished.state !== 'inProgress') {
          this.end(finished, slots)
          break
        }
        // The answers are in, but by Campus Virtual's clock its time isn't up yet.
        this.arrived(slots, finished)
        pause = 1000
      } catch (error) {
        const { refusal } = problemOf(error)
        if (refusal === 'overdue') {
          await this.startGrace()
          break
        }
        if (refusal === 'timeNotUp') {
          // The end has moved, or its grace period began already.
          await this.readCurrent().catch(() => null)
          if (this.inGrace || this.left > 1000) break
          pause = 1000
        } else if (refusal === 'notInProgress') {
          if (await this.isOver()) break
        } else if (error instanceof ApiError && [400, 409, 422].includes(error.status)) {
          if (!bare) pause = 0
          bare = true
        }
      }
      await wait(pause)
    }
    this.ending = false
    if (this.state.timeUp === 'ending') this.set({ timeUp: null })
    // Offline, it goes on when the connection is back.
    if (this.state.timeUp !== 'offline') this.watchClock()
  }

  /** In its grace period no answer can change any more: it can only be handed in. */
  private async startGrace() {
    const { attempt } = this.state
    const grace = (this.quiz.rules.graceSeconds ?? 0) * 1000
    const graceEndsAt =
      attempt.graceEndsAt ??
      (attempt.endsAt && new Date(Date.parse(attempt.endsAt) + grace).toISOString())
    this.take({ ...attempt, state: 'overdue', graceEndsAt, serverTime: this.serverTime() }, [])
    // Read again: Campus Virtual says exactly when the grace period ends.
    await this.readCurrent().catch(() => null)
  }

  private serverTime() {
    return new Date(Date.now() + this.state.offset).toISOString()
  }

  /** Says there is an attempt to come back to, until it is over. */
  private tellRunning() {
    if (this.disposed) return
    const { attempt, ended, timeUp, offset, page, waiting } = this.state
    const runs = attempt.state === 'inProgress' || attempt.state === 'overdue'
    if (!runs || ended || timeUp === 'abandon') return notRunning(this.cmid)
    setRunning({
      cmid: this.cmid,
      attemptId: attempt.id,
      name: this.quiz.name,
      page,
      endsAt: this.endsAt === null ? null : this.endsAt - offset,
      timed: attempt.timed || attempt.state === 'overdue',
      waiting: waiting.size,
    })
  }

  // --- what is known ---

  /**
   * Takes what Campus Virtual answered. An answer that waits here goes on from it, unless there is a
   * newer one from elsewhere (`standingOf`). Any other stays as the student typed it (Moodle tidies
   * an essay's spaces and tags) while it says the same. `replace`: shown as they are there now.
   */
  private take(info: AttemptInfo, read: Question[], replace: Iterable<number> = []) {
    // The answer to an earlier read can come after the end.
    if (this.disposed || this.state.ended) return
    const questions = new Map(this.state.questions)
    const drafts = new Map(this.state.drafts)
    const waiting = new Set(this.state.waiting)
    const refused = new Set(this.state.refused)
    const aside = new Map(this.state.aside)
    const gone: SaidAnswer[] = []
    const over = new Set(replace)
    let { changedElsewhere } = this.state
    const settled = (slot: number) => {
      waiting.delete(slot)
      refused.delete(slot)
      this.bases.delete(slot)
      this.sent.delete(slot)
    }
    for (const q of read) {
      const { slot } = q
      questions.set(slot, q)
      const mine = drafts.get(slot)
      const theirs = draftOf(q)
      if (!mine || over.has(slot)) {
        drafts.set(slot, theirs)
        settled(slot)
        continue
      }
      if (!waiting.has(slot)) {
        if (!sameAnswer(q, mine, theirs)) drafts.set(slot, theirs)
        continue
      }
      const sent = this.sent.get(slot) ?? []
      const standing = standingOf(q, { draft: mine, base: this.bases.get(slot), sent })
      if (standing === 'waits') {
        this.bases.set(slot, baseOf(q))
        // What was sent before the one that is there now can't arrive any more.
        const arrived = sent.map((one) => sameAnswer(q, theirs, one)).lastIndexOf(true)
        this.sent.set(slot, sent.slice(arrived + 1))
        continue
      }
      settled(slot)
      if (standing === 'there') continue
      drafts.set(slot, theirs)
      if (sameAnswer(q, mine, theirs)) continue
      changedElsewhere = true
      this.replaced++
      if (standing === 'elsewhere' && isAnswered(q, mine)) aside.set(slot, mine)
      // It can't be answered any more: the student's own stays to be read.
      if (standing === 'gone') gone.push(this.said(q, mine))
    }
    this.set({
      attempt: info,
      offset: Date.parse(info.serverTime) - Date.now(),
      questions,
      drafts,
      waiting,
      refused,
      aside,
      changedElsewhere,
    })
    this.lose(gone)
    const { left } = this
    if (info.state === 'overdue') {
      this.giveUp([...waiting])
      this.set({ timeUp: left > 0 ? 'grace' : 'abandon' })
    } else if (info.state === 'inProgress' && left > 0 && !this.ending && this.state.timeUp)
      this.set({ timeUp: null })
    this.watchClock()
    this.tellRunning()
  }

  private takePage(read: AttemptPage) {
    this.take(read.attempt, read.questions)
    if (this.state.ended) return
    if (read.page !== this.state.page) this.shownAt = Date.now()
    this.set({
      page: read.page,
      nextPage: read.nextPage,
      pages: new Map(this.state.pages).set(read.page, pageOf(read)),
    })
    this.tellRunning()
  }

  private takeBehind(read: AttemptPage) {
    this.take(read.attempt, read.questions)
    this.set({ pages: new Map(this.state.pages).set(read.page, pageOf(read)) })
  }

  /** The attempt where it is now, on its own page (a sequential quiz's may have moved). */
  private async readCurrent(): Promise<AttemptPage> {
    const read = await readPage(this.cmid, this.id, null)
    if (read.attempt.sequential && read.questions.length > 0) this.takePage(read)
    else this.take(read.attempt, read.questions)
    return read
  }

  /**
   * After a write was refused or got no answer: how the attempt stands. It may be over (handed in
   * elsewhere, or by Campus Virtual itself), or in its grace period. Says whether answering is over.
   */
  private async isOver(): Promise<boolean> {
    const quiz = await readQuiz(this.cmid).catch(() => null)
    const attempt = quiz?.attempts.find((a) => a.id === this.id)
    if (!quiz || !attempt || this.disposed) return false
    if (attempt.state === 'finished' || attempt.state === 'abandoned') {
      keepQuiz(quiz)
      this.end({ attemptId: this.id, state: attempt.state, quiz, leftOut: [] }, [])
      return true
    }
    if (attempt.state !== 'overdue') return false
    if (!this.inGrace) await this.startGrace()
    return true
  }

  private said(q: Question, draft: Draft): SaidAnswer {
    return { slot: q.slot, number: q.number, text: saidIn(q, draft) }
  }

  /** These answers can't be saved any more: they stay on the phone, to be read. */
  private giveUp(slots: number[]) {
    const { questions, drafts, waiting, refused } = this.state
    const lost = slots
      .filter((slot) => waiting.has(slot))
      .map((slot) => {
        const q = questions.get(slot)
        return q
          ? this.said(q, drafts.get(slot) ?? {})
          : (this.keptSaid.get(slot) ?? { slot, number: null, text: '' })
      })
    for (const slot of slots) {
      this.bases.delete(slot)
      this.sent.delete(slot)
    }
    this.set({ waiting: without(waiting, ...slots), refused: without(refused, ...slots) })
    this.lose(lost)
  }

  private lose(lost: SaidAnswer[]) {
    if (lost.length === 0 || this.disposed) return
    const unsaved = [
      ...this.state.unsaved.filter((one) => !lost.some((other) => other.slot === one.slot)),
      ...lost,
    ].sort((a, b) => a.slot - b.slot)
    this.set({ unsaved })
    void keepUnsaved(this.cmid, { attemptId: this.id, answers: unsaved })
  }

  /** These answers went with a write that was answered; `leftOut` says which of them aren't in. */
  private arrived(slots: number[], { leftOut }: Pick<Finished, 'leftOut'>) {
    // An API from before `leftOut` doesn't say.
    this.giveUp(slots.filter((slot) => leftOut?.includes(slot)))
    this.settle(slots)
  }

  private settle(slots: number[]) {
    for (const slot of slots) {
      this.bases.delete(slot)
      this.sent.delete(slot)
    }
    const { waiting, refused } = this.state
    this.set({ waiting: without(waiting, ...slots), refused: without(refused, ...slots) })
  }

  /** It is over. `slots`: the answers that went with the end; any other that waited didn't get in. */
  private end(finished: Finished, slots: number[]) {
    if (this.disposed) return
    clearTimeout(this.saveTimer)
    clearTimeout(this.lastSaveTimer)
    clearTimeout(this.endTimer)
    this.arrived(slots, finished)
    this.giveUp([...this.state.waiting])
    this.set({
      attempt: { ...this.state.attempt, state: finished.state },
      aside: new Map(),
      ended: finished,
      ...(this.ending && { timeUp: finished.state === 'abandoned' ? 'abandon' : 'auto' }),
    })
    void this.keepNow()
    notRunning(this.cmid)
  }

  // --- saving ---

  /** On the phone: what waits, with what it was based on, and what was put aside. */
  private keepNow(): Promise<void> {
    if (this.disposed) return Promise.resolve()
    const { waiting, drafts, questions, aside } = this.state
    const kept: Record<number, KeptAnswer> = {}
    for (const slot of waiting) {
      const draft = drafts.get(slot) ?? {}
      const q = questions.get(slot)
      kept[slot] = {
        draft,
        base: this.bases.get(slot),
        sent: this.sent.get(slot),
        answer: q && answerOf(q, draft),
        said: q ? this.said(q, draft) : this.keptSaid.get(slot),
      }
    }
    for (const [slot, mine] of aside) kept[slot] = { ...kept[slot], aside: mine }
    this.tellRunning()
    return keepWaiting(this.id, kept)
  }

  setDraft(slot: number, draft: Draft) {
    if (this.over || this.state.attempt.state !== 'inProgress') return
    const question = this.state.questions.get(slot)
    if (question && !this.state.waiting.has(slot)) this.bases.set(slot, baseOf(question))
    this.set({
      drafts: new Map(this.state.drafts).set(slot, draft),
      waiting: new Set(this.state.waiting).add(slot),
      refused: without(this.state.refused, slot),
    })
    clearTimeout(this.keepTimer)
    this.keepTimer = setTimeout(() => void this.keepNow(), 400)
    this.saveSoon()
  }

  private saveSoon() {
    clearTimeout(this.saveTimer)
    // Later than this it goes with the end itself.
    if (this.left > LAST_SAVE + SAVE_AFTER)
      this.saveTimer = setTimeout(() => void this.flush(), SAVE_AFTER)
  }

  /** The student's own answer again, instead of the newer one from elsewhere. */
  useAside(slot: number) {
    const mine = this.state.aside.get(slot)
    if (!mine) return
    const aside = new Map(this.state.aside)
    aside.delete(slot)
    this.set({ aside, changedElsewhere: aside.size > 0 })
    this.setDraft(slot, mine)
  }

  dismissChanged = () => this.set({ changedElsewhere: false })

  /** The answers that wait and can go now; at the end also an essay's whose files are on their way. */
  private sendable(atTheEnd = false): number[] {
    const { waiting, refused, uploading, questions, attempt, page } = this.state
    if (attempt.state !== 'inProgress') return []
    return [...waiting].filter((slot) => {
      const q = questions.get(slot)
      return (
        q &&
        !refused.has(slot) &&
        (atTheEnd || !uploading.has(slot)) &&
        (!attempt.sequential || q.page === page)
      )
    })
  }

  private answers = (slots: number[]) =>
    slots.map((slot) =>
      answerOf(this.state.questions.get(slot)!, this.state.drafts.get(slot) ?? {}),
    )

  /** Sends what waits. `now`: in the last seconds too, when the end may not come with this app open. */
  flush = (now = false): Promise<void> => this.queue(() => this.save(now))

  private async save(now = true): Promise<void> {
    if (this.over || this.state.attempt.state !== 'inProgress') return
    if (!now && this.left < LAST_SAVE - SAVE_ARRIVES) return
    if ([...this.state.waiting].every((slot) => this.state.refused.has(slot))) {
      // Nothing is left to save: also when what waited was handed in with its page.
      if (this.state.save.kind !== 'saved') this.set({ save: { kind: 'saved', at: Date.now() } })
      return
    }
    if (!onlineManager.isOnline()) return this.set({ save: { kind: 'offline' } })
    this.set({ save: { kind: 'saving' } })
    try {
      await this.readKept()
      await this.put(this.sendable())
      this.set({ save: { kind: 'saved', at: Date.now() } })
    } catch (error) {
      if (!mayHaveHappened(error) && (await this.isOver())) return
      this.set({ save: { kind: onlineManager.isOnline() ? 'failed' : 'offline' } })
    }
  }

  /**
   * After the app was closed: answers kept on the phone for pages that aren't read yet. A question
   * has to be read before its answer can be sent. A sequential quiz's earlier pages are closed.
   */
  private async readKept() {
    const { attempt, page } = this.state
    const unread = () => [...this.state.waiting].filter((slot) => !this.state.questions.has(slot))
    if (attempt.sequential)
      return this.giveUp(
        [...this.state.waiting].filter((slot) => this.state.questions.get(slot)?.page !== page),
      )
    if (unread().length === 0) return
    const { questions } = await readSummary(this.cmid, this.id)
    const slots = unread()
    const pages = new Set(questions.filter((q) => slots.includes(q.slot)).map((q) => q.page))
    for (const at of pages) this.takeBehind(await readPage(this.cmid, this.id, at))
  }

  /** Saves these answers. One that isn't taken is marked, and the others go without it. */
  private async put(slots: number[], again = true): Promise<void> {
    if (slots.length === 0) return
    const { drafts } = this.state
    const sending = new Map(slots.map((slot) => [slot, drafts.get(slot) ?? {}]))
    // Kept before it goes: found there after a restart, it is ours.
    for (const [slot, draft] of sending)
      this.sent.set(slot, [...(this.sent.get(slot) ?? []), draft])
    await this.keepNow()
    let update: AttemptUpdate
    try {
      update = await saveAnswers(this.cmid, this.id, this.answers(slots))
    } catch (error) {
      if (mayHaveHappened(error)) throw error
      // Refused: it isn't there.
      for (const [slot, draft] of sending)
        this.sent.set(
          slot,
          (this.sent.get(slot) ?? []).filter((one) => one !== draft),
        )
      const { type, refusal, slots: named } = problemOf(error)
      const still = () => this.sendable().filter((slot) => sending.has(slot))
      if (type === CHANGED) {
        if (!again) throw error
        await this.readAgain(named.length > 0 ? named : slots)
        return this.put(still(), false)
      }
      const closed = refusal === 'questionClosed'
      if (!closed && error instanceof ApiError && error.status !== 400) throw error
      const bad = slots.length === 1 ? slots : slots.filter((slot) => named.includes(slot))
      if (bad.length === 0) {
        // It doesn't say which: one by one.
        for (const slot of slots) await this.put([slot], again)
        return
      }
      this.set({ refused: new Set([...this.state.refused, ...bad]) })
      // Checked meanwhile, perhaps by this phone without hearing back: shown as it is.
      if (closed) await this.readAgain(bad)
      return this.put(still(), again)
    }
    if (this.disposed || this.state.ended) return
    // Only what didn't change again on its way is saved; that goes on from here.
    this.set({
      waiting: without(
        this.state.waiting,
        ...slots.filter((slot) => this.state.drafts.get(slot) === sending.get(slot)),
      ),
    })
    this.take(update.attempt, update.questions)
    for (const slot of slots) {
      this.sent.delete(slot)
      if (!this.state.waiting.has(slot)) this.bases.delete(slot)
    }
    await this.keepNow()
  }

  /** Reads these questions' pages again (none named: of all that wait). */
  private async readAgain(slots: number[]) {
    const { questions, waiting } = this.state
    const pages = new Set(
      (slots.length > 0 ? slots : [...waiting]).map((slot) => questions.get(slot)?.page),
    )
    for (const page of pages)
      if (page !== undefined) this.takeBehind(await readPage(this.cmid, this.id, page))
    await this.keepNow()
  }

  // --- moving ---

  /**
   * To another page (free navigation); what waits is saved meanwhile. A page read before opens at
   * once, offline too, and is read again behind it, after the saves: read earlier it could bring
   * back an answer from before them.
   */
  goTo = async (page: number) => {
    const known = this.state.pages.get(page)
    if (known) {
      this.set({ page, nextPage: known.next })
      this.tellRunning()
      return void this.refresh()
    }
    if (this.over) return
    void this.flush()
    try {
      this.takePage(await readPage(this.cmid, this.id, page))
    } catch (error) {
      if (mayHaveHappened(error) || !(await this.isOver())) throw error
    }
  }

  /** What is on screen as Campus Virtual has it now, once what waits is saved. */
  refresh = () => {
    const { page } = this.state
    return this.queue(async () => {
      await this.save(false)
      if (this.over || this.left < LAST_SAVE || !onlineManager.isOnline()) return
      if (this.state.attempt.sequential || this.state.attempt.state !== 'inProgress')
        await this.readCurrent()
      else this.takeBehind(await readPage(this.cmid, this.id, page))
    }).catch(async (error: unknown) => {
      if (!mayHaveHappened(error)) await this.isOver()
    })
  }

  /**
   * To the page after `from` in a sequential quiz: that one is handed in, and there's no coming
   * back. False when it stayed: pressed twice, or an answer on it was changed elsewhere or isn't
   * taken, which the student sees first.
   */
  moveOn = async (from: number): Promise<boolean> => {
    if (this.moving || from !== this.state.page || Date.now() - this.shownAt < STEADY) return false
    this.moving = true
    try {
      return await this.queue(() => this.next())
    } finally {
      this.moving = false
    }
  }

  private async next(again = true): Promise<boolean> {
    const { page, nextPage, pages, questions, refused } = this.state
    if (nextPage === null || this.over) return false
    const slots = (pages.get(page)?.slots ?? []).filter((slot) => {
      const input = questions.get(slot)?.input
      return input && !input.readOnly && !refused.has(slot)
    })
    try {
      const read = await moveForward(this.cmid, this.id, nextPage, this.answers(slots))
      this.movedTo(read, slots)
      return true
    } catch (error) {
      const { type, refusal } = problemOf(error)
      const lost = mayHaveHappened(error)
      if (!lost && type !== CHANGED && refusal !== 'notThisPage') {
        if (error instanceof ApiError && (error.status === 400 || refusal === 'questionClosed')) {
          // Saving finds out which answer isn't taken, and marks it.
          await this.save()
          if (this.state.refused.size > refused.size) return false
        } else if (await this.isOver()) return false
        throw error
      }
      // It may have moved all the same, or its answers went and the move didn't.
      const { replaced } = this
      const now = await readPage(this.cmid, this.id, null).catch(() => null)
      if (!now || this.disposed) throw error
      if (now.page !== page && now.questions.length > 0) {
        this.movedTo(now, slots)
        return true
      }
      this.take(now.attempt, now.questions)
      if (this.replaced > replaced || this.state.attempt.state !== 'inProgress') return false
      if (lost || !again) throw error
      return this.next(false)
    }
  }

  /** The page before is closed; `slots`: its answers that went with it. */
  private movedTo(read: AttemptPage, slots: number[]) {
    this.settle(slots)
    this.takePage(read)
    this.giveUp(
      [...this.state.waiting].filter((slot) => this.state.questions.get(slot)?.page !== read.page),
    )
    this.set({ save: { kind: 'saved', at: Date.now() } })
    void this.keepNow()
  }

  // --- one question ---

  /** Runs a write about one question; the answer it came back with is the one shown. */
  private about(slot: number, write: (question: Question) => Promise<AttemptUpdate>) {
    return this.queue(async () => {
      const mine = this.state.drafts.get(slot)
      await this.save()
      const question = this.state.questions.get(slot)
      if (!question || this.over || this.state.refused.has(slot)) return
      // A newer answer from elsewhere came with the save: the student sees that one first.
      if (this.state.drafts.get(slot) !== mine) return
      try {
        const update = await write(question)
        this.take(update.attempt, update.questions, [slot])
        void this.keepNow()
      } catch (error) {
        const { type } = problemOf(error)
        if (type !== CHANGED && !mayHaveHappened(error)) {
          if (await this.isOver()) return
          throw error
        }
        // It may be done, or changed elsewhere: shown as it is now, and nothing is said to be done.
        await this.readAgain([slot]).catch(() => {
          throw error
        })
        if (type === CHANGED) this.set({ changedElsewhere: true })
        if (this.state.questions.get(slot)?.sequenceCheck !== question.sequenceCheck) return
        throw error
      }
    })
  }

  check = (slot: number) =>
    this.about(slot, (q) =>
      checkQuestion(this.cmid, this.id, answerOf(q, this.state.drafts.get(slot) ?? {})),
    )

  tryAgain = (slot: number) =>
    this.about(slot, (q) => tryAgain(this.cmid, this.id, slot, q.sequenceCheck))

  /**
   * An essay's files: exactly `keep` and the new `files`. They can take minutes, so everything else
   * goes on meanwhile; the essay's own text waits for them, and goes on from what they come back with.
   */
  attach = async (slot: number, keep: string[], files: PickedFile[]) => {
    if (this.over || this.state.uploading.has(slot)) return
    await this.flush()
    const question = this.state.questions.get(slot)
    if (!question || this.over) return
    const had = question.input?.essay?.files.length ?? 0
    this.set({ uploading: new Set(this.state.uploading).add(slot) })
    try {
      const { sequenceCheck } = question
      const update = await saveAttachments(this.cmid, this.id, slot, { sequenceCheck, keep, files })
      if (this.state.ended) return
      // The text there is newer now, but it's ours: what is typed meanwhile goes on from it.
      this.sent.set(slot, [...(this.sent.get(slot) ?? []), draftOf(question)])
      this.take(update.attempt, update.questions)
      if (!this.state.waiting.has(slot)) this.sent.delete(slot)
    } catch (error) {
      if (this.over) throw error
      if (problemOf(error).type !== CHANGED && !mayHaveHappened(error)) {
        if (await this.isOver()) return
        throw error
      }
      await this.readAgain([slot]).catch(() => undefined)
      const now = this.state.questions.get(slot)?.input?.essay?.files.length ?? 0
      if (now !== keep.length + files.length || now === had) throw error
    } finally {
      this.set({ uploading: without(this.state.uploading, slot) })
      if (this.state.waiting.has(slot)) this.saveSoon()
    }
  }

  /** Shown at once; Campus Virtual's answer settles it. */
  flag = (slot: number, flagged: boolean) => {
    const show = (on: boolean) => {
      const q = this.state.questions.get(slot)
      if (q) this.set({ questions: new Map(this.state.questions).set(slot, { ...q, flagged: on }) })
    }
    show(flagged)
    return this.queue(async () => {
      if (this.over) return
      try {
        const update = await flagQuestion(this.cmid, this.id, slot, flagged)
        this.take(update.attempt, update.questions)
      } catch (error) {
        show(!flagged)
        throw error
      }
    })
  }

  // --- handing in ---

  summary = (): Promise<AttemptSummary> =>
    this.queue(async () => {
      await this.save()
      return readSummary(this.cmid, this.id)
    })

  private send(slots: number[], how: { confirm: boolean; timeUp: boolean }) {
    const answers = this.answers(slots).map((answer) =>
      // A save without an answer yet may be there already: newer than what this phone read, but ours.
      how.timeUp && (this.sent.get(answer.slot)?.length ?? 0) > 0
        ? { ...answer, savedAt: this.serverTime() }
        : answer,
    )
    return finishAttempt(this.cmid, this.id, { ...how, answers })
  }

  /** The last question before handing in is on screen: `finish` counts from a moment after this. */
  askFinish() {
    this.askedAt = Date.now()
  }

  /**
   * Hands it in, once: after its last question was on screen for a moment, so a double tap on the one
   * before isn't an answer to it. `changed`: it stayed, because an answer was changed elsewhere and
   * the student sees that one first. Null: not asked yet, or already on its way.
   */
  finish = async (): Promise<'done' | 'changed' | null> => {
    if (this.finishing || this.askedAt === null || Date.now() - this.askedAt < STEADY) return null
    if (this.state.uploading.size > 0) return null
    this.finishing = true
    this.askedAt = null
    try {
      return await this.queue(() => this.handIn())
    } finally {
      this.finishing = false
    }
  }

  private async handIn(): Promise<'done' | 'changed'> {
    const { replaced } = this
    /** So near the end that a read could end it first: as at the end itself, nothing reads it. */
    const late = () => this.left < LAST_SAVE
    // Also finds out which answers aren't taken: they are left out.
    if (!late()) await this.save()
    for (let tries = 0; ; tries++) {
      if (this.state.ended) return 'done'
      if (this.replaced > replaced) return 'changed'
      const slots = this.sendable()
      try {
        this.end(await this.send(slots, { confirm: true, timeUp: late() }), slots)
        return 'done'
      } catch (error) {
        const { type, refusal, slots: named } = problemOf(error)
        if (tries < 2 && type === CHANGED) await this.readAgain(named)
        // Answers can't change any more, but it can be handed in.
        else if (tries < 2 && refusal === 'overdue') await this.startGrace()
        // Without an answer it may be in; asked again, it says so.
        else if (tries < 1 && mayHaveHappened(error)) await wait(1000)
        else if ((await this.isOver()) && this.state.ended) return 'done'
        else throw error
      }
    }
  }
}

// --- the ones that are running ---

const sessions = new Map<number, AttemptSession>()
const watchers = new Set<() => void>()
function setSession(cmid: number, next: AttemptSession | null) {
  const before = sessions.get(cmid)
  if (before !== next) before?.dispose()
  if (next) sessions.set(cmid, next)
  else sessions.delete(cmid)
  for (const changed of watchers) changed()
}

/** Opens an attempt that was just started or continued, with the answers kept on this phone. */
export async function openSession(quiz: Quiz, start: AttemptPage) {
  const kept = await readWaiting(start.attempt.id)
  const open = sessions.get(quiz.cmid)
  if (open && open.id === start.attempt.id && !open.state.ended) return open
  const session = new AttemptSession(quiz, start, kept)
  setSession(quiz.cmid, session)
  // The quiz's own screen, under this one, offers to go on instead of to start.
  void queryClient.invalidateQueries({ queryKey: quizKey(quiz.cmid), exact: true })
  return session
}

/**
 * Its time ran out while the app was closed: ended with the answers kept on the phone, before
 * anything reads it (a read would end it without them). True when it is over.
 */
async function endLate({ cmid, attemptId }: RunningQuiz): Promise<boolean> {
  const kept = Object.values(await readWaiting(attemptId)).filter((answer) => answer.draft)
  const answers = kept.map(({ answer }) => answer).filter((answer) => answer !== undefined)
  let finished: Finished
  try {
    finished = await finishAttempt(cmid, attemptId, { confirm: false, timeUp: true, answers })
  } catch (error) {
    // It has more time, or its grace period began: opened as any other.
    if (error instanceof ApiError && error.status === 409) return false
    throw error
  }
  const lost = kept
    .filter(({ answer }) => !answer || finished.leftOut?.includes(answer.slot))
    .map(({ said }) => said)
    .filter((said) => said !== undefined)
  if (finished.state !== 'inProgress') {
    if (lost.length > 0) await keepUnsaved(cmid, { attemptId, answers: lost })
    await keepWaiting(attemptId, {})
  }
  if (finished.state !== 'finished' && finished.state !== 'abandoned') return false
  notRunning(cmid)
  return true
}

/**
 * Continues the attempt that runs on Campus Virtual, after the app was closed; false when there is
 * none any more. Never starts one: that is the quiz's own screen's to ask.
 */
export async function resumeSession(cmid: number, password: string | null): Promise<boolean> {
  if (sessionOf(cmid)) return true
  const last = runningQuizzes().find((quiz) => quiz.cmid === cmid)
  if (last?.endsAt && last.endsAt <= Date.now() && (await endLate(last))) return false
  const quiz = await readQuiz(cmid)
  const attempt = quiz.attempts.find((a) => a.state === 'inProgress' || a.state === 'overdue')
  if (!attempt || quiz.attemptMode !== 'inApp') {
    // Over meanwhile, or taken on Campus Virtual: what still waited didn't get in.
    keepQuiz(quiz)
    if (last && !attempt) await loseKept(last)
    notRunning(cmid)
    return false
  }
  const { page } = await startAttempt(cmid, password, false)
  const session = await openSession(quiz, page)
  // Back to the page the student was on, where the quiz lets them.
  if (last?.attemptId === session.id && last.page !== page.page && !page.attempt.sequential)
    await session.goTo(last.page).catch(() => undefined)
  return true
}

/** The attempt ended without the answers kept for it: they stay to be read. */
async function loseKept({ cmid, attemptId }: RunningQuiz) {
  const answers = Object.values(await readWaiting(attemptId))
    .filter((answer) => answer.draft)
    .map(({ said }) => said)
    .filter((said) => said !== undefined)
  if (answers.length > 0) await keepUnsaved(cmid, { attemptId, answers })
  await keepWaiting(attemptId, {})
}

/** The quiz's screen read that no attempt runs: one the phone still knew of ended meanwhile. */
export async function foundOver(cmid: number) {
  const last = runningQuizzes().find((quiz) => quiz.cmid === cmid)
  // An open session finds out by itself, and may have started after that was read.
  if (!last || sessions.has(cmid) || resuming.has(cmid)) return
  await loseKept(last)
  notRunning(cmid)
}

const resuming = new Set<number>()

/**
 * From the app's start: goes on with every attempt the phone still holds answers for, so they are
 * sent without the student having to open it; again each time the connection or the app comes back,
 * until it worked. Returns what stops it.
 */
export function sendKept(): () => void {
  const go = () => {
    if (!onlineManager.isOnline()) return
    for (const running of runningQuizzes()) {
      const { cmid, attemptId } = running
      if (sessions.has(cmid) || resuming.has(cmid)) continue
      resuming.add(cmid)
      void readWaiting(attemptId)
        .then((kept) => Object.values(kept).some((answer) => answer.draft))
        // It asks for the quiz's password, or there is no answer: its own screen goes on with it.
        .then((waits) => waits && resumeSession(cmid, null))
        .catch(() => undefined)
        .finally(() => resuming.delete(cmid))
    }
  }
  go()
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'active') go()
  })
  const online = onlineManager.subscribe(go)
  return () => {
    app.remove()
    online()
  }
}

/** The quiz's attempt, while the app has it open. */
export const useSession = (cmid: number) =>
  useSyncExternalStore(
    (changed) => {
      watchers.add(changed)
      return () => void watchers.delete(changed)
    },
    () => sessions.get(cmid) ?? null,
  )
export const sessionOf = (cmid: number) => sessions.get(cmid) ?? null

/** Over and read: the session goes. */
export const closeSession = (session: AttemptSession) => {
  if (sessions.get(session.cmid) === session) setSession(session.cmid, null)
}
/** Sign-out. */
export const dropSessions = () => {
  for (const cmid of [...sessions.keys()]) setSession(cmid, null)
}
