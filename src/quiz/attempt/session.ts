import { onlineManager } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

import { ApiError, fateOf } from '@/api/client'
import { queryClient } from '@/api/queryClient'

import { quizKey, takenHere, type Quiz, type QuizAttempt } from '../api'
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
  type Answer,
  type AttemptInfo,
  type AttemptPage,
  type AttemptSummary,
  type AttemptUpdate,
  type Finished,
  type PickedFile,
  type Question,
} from './api'
import { answerOf, draftOf, isAnswered, saidIn, sameAnswer, type Draft } from './draft'
import { forgetEnded, tellEnded } from './ended'
import {
  keepUnsaved,
  keepWaiting,
  mergeSaid,
  notRunning,
  readUnsaved,
  readWaiting,
  recallRunning,
  runningQuizzes,
  setRunning,
  type KeptAnswer,
  type RunningQuiz,
  type SaidAnswer,
} from './kept'
import { awake, guesses, ServerClock, steady } from './time'

/** Saved this long after the last change, and every minute while something waits. */
const SAVE_AFTER = 3000
const SAVE_EVERY = 60_000
/**
 * From this long before its end an attempt can only be handed in: whatever else reaches Campus
 * Virtual after the end would end it without its last answers, or for nothing at all. The API
 * refuses from the same moment (`campus-virtual-quiz-hand-in`); here it is earlier when answers
 * usually take longer than that, up to a limit. What is typed after it goes with the hand-in.
 */
const HAND_IN = 8000
const HAND_IN_AT_MOST = 30_000
/** How many of the last answers say what is usual. */
const LAST_ANSWERS = 5
/**
 * With nothing left to send, another device may still bring its last answers: this one goes only this
 * long after the end, and a little later at random, so that two of them don't come at once (the same
 * in both apps). Not long where a late attempt doesn't count: how late a hand-in UPT's Campus Virtual
 * takes isn't known, and there all of it is at stake.
 */
const othersFirst = (overdue: AttemptInfo['overdue'] | null | undefined) =>
  overdue === 'autoAbandon' ? 3000 + Math.random() * 1000 : 10_000 + Math.random() * 4000
/** Before that wait the quiz is asked whether there is more time; its answer isn't waited for longer. */
const ASK_FIRST = 4000
/** The last save, this long before that. */
const LAST_SAVE = 2000
/** At the end, a save and an essay's files that are still on their way get this long to arrive. */
const SAVE_ARRIVES = 1000
const FILES_ARRIVE = 5000
/** Campus Virtual takes a hand-in for a minute after the grace period's end; this much is sure. */
const STILL_TAKEN = 50_000
/** After that it is asked how the attempt ended: again after this long, then less and less often. */
const ASK_AGAIN = 5000
const ASK_AGAIN_AT_MOST = 60_000
/** The API lets an attempt end this much early, by its own clock. */
const EARLY = 5000
/** A final button counts only once it has been on screen this long: a double tap isn't an answer. */
export const STEADY = 500

const CHANGED = 'campus-virtual-quiz-changed'
const ONLY_HAND_IN = 'campus-virtual-quiz-hand-in'
const WRITTEN = 'campus-virtual-written'
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** The API or Campus Virtual said no. Anything else is no answer to what was asked. */
const saidNo = (error: unknown) => error instanceof ApiError && error.status < 500
/** It was made, or nobody knows (`fateOf`): only what Campus Virtual has now says so. */
const mayBeIn = (error: unknown) =>
  !(error instanceof Closing) && !saidNo(error) && fateOf(error) !== 'not'

/** Not done: the attempt ends any moment now, and what the student answered goes with its hand-in. */
export class Closing extends Error {
  constructor(
    /** For an essay's files: the API has them, and they go in with it. */
    readonly filesKept = false,
  ) {
    super('the attempt can only be handed in')
    this.name = 'Closing'
  }
}

export interface AttemptState {
  attempt: AttemptInfo
  page: number
  nextPage: number | null
  /** Every question read so far, by its slot. */
  questions: ReadonlyMap<number, Question>
  /** The pages read so far: their slots, and the page after each. */
  pages: ReadonlyMap<number, { slots: number[]; next: number | null }>
  drafts: ReadonlyMap<number, Draft>
  /** Changed here, not known to be on Campus Virtual yet. */
  waiting: ReadonlySet<number>
  /** Of those, the ones Campus Virtual doesn't take: not sent again until the student changes them. */
  refused: ReadonlySet<number>
  save: { kind: 'saved'; at: number | null } | { kind: 'saving' | 'offline' | 'failed' }
  /** An answer was changed somewhere else, and that one is shown now. */
  changedElsewhere: boolean
  /** The student's own answers that a newer one from elsewhere replaced: theirs to use again. */
  aside: ReadonlyMap<number, Draft>
  /** Essays whose files are on their way. */
  uploading: ReadonlySet<number>
  /**
   * Its time ran out: being handed in, handed in by the quiz, time left in which only the student can
   * hand it in, that ran out too and Campus Virtual is asked how it ended, not in time (it said so),
   * or no internet to ask.
   */
  timeUp: 'ending' | 'auto' | 'grace' | 'asking' | 'abandon' | 'offline' | null
  /** Answers and files that didn't get in, or may not have. */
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
/** Answers as they were sent: one that changed since isn't among them any more. */
type Sent = ReadonlyMap<number, Draft>

/**
 * An attempt in progress (`mobile-d/05` §5.1; the web's `useAttempt`), outside any screen: the
 * student can go elsewhere in the app, and it goes on saving and ends on time. Tested in
 * `tests/quiz/session.test.ts`; how it ends is agreed with the API (CampusPulse-ro/api#146).
 *
 * - Answers are saved 3 s after a change, on a page change, when the app goes to the background and
 *   every minute while any waits. What waits is kept on the phone too.
 * - Every answer carries when the student gave it. The API decides by that which one is the last;
 *   one given later somewhere else is shown, and the student's own is put aside for them. One
 *   Campus Virtual doesn't take holds up no other.
 * - What can't be undone (the next page of a sequential quiz, handing in) happens once, whatever is
 *   pressed twice.
 * - The server's clock times it. Near the end every request but the hand-in stops (`ask`): the last
 *   answers go with that, and whatever may not have got in is said, and kept to read.
 * - Writes go one after the other, but an essay's files, which can take minutes, hold nothing up.
 */
export class AttemptSession {
  state: AttemptState
  readonly clock: ServerClock
  private listeners = new Set<() => void>()
  /** The writes, one after the other. */
  private last: Promise<unknown> = Promise.resolve()
  /** When the answers that wait were given, on the server's clock. */
  private typedAt = new Map<number, string>()
  /** Kept answers of questions that aren't read yet: in words, and as they are sent. */
  private keptSaid = new Map<number, SaidAnswer>()
  private keptAnswers = new Map<number, Answer>()
  /** The answers that went with a move to another page, while it isn't known whether it was made. */
  private went: { to: number; sent: Sent } | null = null
  /** Essays' files that aren't known to be in: their names, and those that the API has. */
  private files = new Map<number, string[]>()
  private filesKept = new Set<number>()
  private uploads = new Set<Promise<void>>()
  /** Essays whose text waits until their files are in. */
  private held = new Set<number>()
  /** When the answers that Campus Virtual has from here were given. */
  private inAt = new Map<number, string>()
  /** Answers that went with a move without a reply, now that the attempt has moved: are they in? */
  private unconfirmed: Sent | null = null
  /** How long the last answers took. */
  private took: number[]
  /** The guesses about how long the phone slept (`guesses`) that a server's time has settled. */
  private settled = guesses()
  /** Behind another app, where nothing runs for long; leaving ends the wait for other devices. */
  private away = false
  private hurry: (() => void) | null = null
  /** The app or the connection is back: ends the wait before Campus Virtual is asked again. */
  private wake: (() => void) | null = null
  /** Essays whose files changed there and couldn't be read since. */
  private unread = new Set<number>()
  /** Its screen is there: what happens to it is said on it. */
  private onScreen = false
  private isTold = false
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
    unsaved: SaidAnswer[],
    /** When the attempt was asked for (`steady`). */
    askedAt: number,
  ) {
    const drafts = new Map<number, Draft>()
    const aside = new Map<number, Draft>()
    const went = new Map<number, Draft>()
    for (const [key, one] of Object.entries(kept)) {
      const slot = Number(key)
      if (one.aside) aside.set(slot, one.aside)
      if (one.said) this.keptSaid.set(slot, one.said)
      if (one.files) this.files.set(slot, one.files)
      if (one.filesKept) this.filesKept.add(slot)
      if (!one.draft) continue
      drafts.set(slot, one.draft)
      if (one.wentTo !== undefined && one.wentTo <= start.page) went.set(slot, one.draft)
      if (one.typedAt) this.typedAt.set(slot, one.typedAt)
      if (one.answer) this.keptAnswers.set(slot, one.answer)
    }
    this.clock = new ServerClock(start.attempt.serverTime, askedAt)
    this.took = [steady() - askedAt]
    if (went.size > 0) this.unconfirmed = went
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
      changedElsewhere: false,
      aside,
      uploading: new Set(),
      timeUp: null,
      unsaved,
      ended: null,
    }
    this.every = setInterval(() => {
      if (this.state.waiting.size + this.unread.size > 0) void this.flush()
    }, SAVE_EVERY)
    const app = AppState.addEventListener('change', (next) => {
      this.away = next !== 'active'
      if (next === 'active') {
        // The phone's clock may have been corrected meanwhile, and the end not be near at all.
        if (this.unsure && this.closing && !this.over) void this.sync()
        this.watchClock()
        this.tellRunning()
        this.wake?.()
      } else {
        clearTimeout(this.keepTimer)
        void this.keepNow()
        // Nothing runs behind another app: now or not at all.
        this.hurry?.()
      }
      void this.flush()
    })
    this.stops = [
      () => app.remove(),
      onlineManager.subscribe((online) => {
        if (!online) return
        this.wake?.()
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

  /** Its screen came or went. */
  show(there: boolean) {
    this.onScreen = there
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
  get left() {
    return this.endsAt === null ? Infinity : this.endsAt - this.clock.now()
  }

  /** The same as told at a tick of the screen's clock: for the answers, then for handing it in. */
  leftAt = (_tick: number) => Math.max(0, this.left + (this.left > 0 ? 0 : this.graceAhead))

  /** A quiz with a grace period: at the end of its time only the student can hand it in. */
  private get hasGrace() {
    return this.inGrace || this.state.attempt.overdue === 'gracePeriod'
  }

  /** How long the grace period is that comes after `left`; 0 when it runs already. */
  private get graceAhead() {
    return this.hasGrace && !this.inGrace ? (this.quiz.rules.graceSeconds ?? 0) * 1000 : 0
  }

  private now = () => new Date(this.clock.now()).toISOString()

  /** Its time ran out, and it can only be handed in as it is. */
  private get inGrace() {
    return this.state.attempt.state === 'overdue'
  }

  /** A grace period's hand-in is taken a moment longer than its time says. */
  private get leftToHandIn() {
    return this.left + (this.inGrace ? STILL_TAKEN : 0)
  }

  /** Its time is up, or it is over: nothing can be answered any more. */
  private get over() {
    return this.disposed || this.state.ended !== null || this.ending || this.left <= 0
  }

  /**
   * The second slowest of the last answers is what they usually take at worst: one that was slow
   * says nothing about the next, two mean a slow connection.
   */
  private get handInFrom() {
    const [slowest = 0, usual = slowest] = [...this.took].sort((a, b) => b - a)
    return Math.min(HAND_IN_AT_MOST, Math.max(HAND_IN, usual))
  }

  /** The phone slept since the server last said its time. */
  private get unsure() {
    return this.settled !== guesses()
  }

  /** The end is seconds away, or was: only the hand-in goes to Campus Virtual now. */
  get closing() {
    return this.over || this.left <= this.handInFrom
  }

  /**
   * Every request that looks at the attempt goes through here, the hand-in alone doesn't: near the
   * end nothing is sent (`Closing`), but the one that asks whether it is (`sync`). When only the API
   * knows that it is that late, it says so.
   */
  private async ask<T extends { attempt: AttemptInfo }>(
    request: () => Promise<T>,
    { withFiles = false, sync = false } = {},
  ): Promise<T> {
    if (this.closing && !sync) throw new Closing()
    const askedAt = steady()
    const from = awake()
    const guessed = guesses()
    try {
      const answer = await request()
      this.clock.heard(answer.attempt.serverTime, askedAt)
      this.settled = guessed
      // How long files take says nothing about the rest.
      if (!withFiles) this.took = [...this.took, awake() - from].slice(-LAST_ANSWERS)
      return answer
    } catch (error) {
      const { type, endsAt, filesKept } = problemOf(error)
      if (type !== ONLY_HAND_IN) throw error
      if (endsAt) {
        const at = Date.parse(endsAt)
        this.clock.atLeast(at - HAND_IN)
        if (Math.abs(at - (this.endsAt ?? 0)) > 1000) await this.isOver()
        this.watchClock()
      }
      throw new Closing(filesKept)
    }
  }

  /**
   * Asks what time it is there, once, also when nothing else may go: this phone thinks that the end
   * is near, but its clock may be wrong. The API answers no read when it is.
   */
  private async sync() {
    this.settled = guesses()
    await this.readCurrent({ sync: true }).catch(() => null)
    this.watchClock()
  }

  private watchClock() {
    clearTimeout(this.lastSaveTimer)
    clearTimeout(this.endTimer)
    const { left } = this
    if (this.disposed || this.state.ended || this.ending || left > 2_147_000_000) return
    if (left <= 0 && this.state.timeUp === 'offline') return
    this.endTimer = setTimeout(() => void this.outOfTime(), Math.max(0, this.leftToHandIn))
    const save = left - this.handInFrom - LAST_SAVE
    if (!this.inGrace && save > 0) this.lastSaveTimer = setTimeout(() => void this.flush(), save)
  }

  /**
   * Time's up: locked, then ended as the quiz says (handed in, a grace period, or not counted), with
   * the answers that waited: Campus Virtual takes them for a minute after the end, unless something
   * looks at the attempt first. With none, other devices go first. It goes on trying for as long as
   * there is a connection; asked again after a lost answer, it says how it ended. When the teacher
   * gave more time meanwhile, the student goes on.
   */
  private async outOfTime() {
    if (this.ending || this.disposed || this.state.ended) return
    if (this.leftToHandIn > 0) return this.watchClock()
    if (this.inGrace) return this.afterGrace()
    this.ending = true
    clearTimeout(this.saveTimer)
    // Its answers are saved then, not handed in: the student has to know that at once.
    this.set({ timeUp: this.hasGrace ? 'grace' : 'ending' })
    await Promise.race([this.last, wait(SAVE_ARRIVES)])
    await this.filesArrive()
    await this.othersFirst()
    /** An answer was refused: the attempt ends without them. */
    let bare = false
    for (let tries = 0; !this.disposed && !this.state.ended && this.left <= 0; tries++) {
      if (!onlineManager.isOnline()) {
        this.set({ timeUp: 'offline' })
        break
      }
      let pause = Math.min(15_000, 1000 * 2 ** tries)
      const slots = bare ? [] : this.sendable(true)
      const sent = this.sending(slots)
      try {
        const finished = await this.send(slots, { confirm: false, timeUp: true })
        if (this.disposed) break
        if (finished.state === 'overdue') {
          this.arrived(sent, finished)
          this.startGrace(finished.quiz)
        } else this.end(finished, sent)
        break
      } catch (error) {
        const { refusal, endsAt } = problemOf(error)
        if (refusal === 'timeNotUp') {
          // By Campus Virtual's clock it goes on, or the teacher gave more time.
          if (endsAt) this.goesOnUntil(endsAt)
          else await this.isOver()
          if (this.left > 0) await this.sync()
          if (this.inGrace || this.left > 0) break
          pause = 1000
        } else if (refusal === 'overdue' || refusal === 'notInProgress') {
          if (await this.isOver()) break
        } else if (error instanceof ApiError && [400, 409, 422].includes(error.status)) {
          if (!bare) pause = 0
          bare = true
        }
      }
      await wait(pause)
    }
    this.ending = false
    if (!this.inGrace && (this.state.timeUp === 'ending' || this.state.timeUp === 'grace'))
      this.set({ timeUp: null })
    // Offline, it goes on when the connection is back.
    if (this.state.timeUp !== 'offline') this.watchClock()
  }

  /**
   * The grace period ran out here too. It may have been handed in on another device, or the teacher
   * gave more time: it is over when Campus Virtual says so, which can take it a minute or two.
   */
  private async afterGrace() {
    this.ending = true
    this.set({ timeUp: 'asking' })
    for (let pause = ASK_AGAIN; !this.disposed; pause = Math.min(ASK_AGAIN_AT_MOST, pause * 2)) {
      if (onlineManager.isOnline()) {
        // The phone's clock may have been corrected meanwhile, and there is time left.
        if (this.unsure) await this.sync()
        if (this.leftToHandIn <= 0) await this.isOver()
      }
      if (this.disposed || this.state.ended || this.leftToHandIn > 0) break
      const woken = new Promise<void>((resolve) => (this.wake = resolve))
      await Promise.race([wait(pause), woken])
      this.wake = null
    }
    this.ending = false
    if (this.state.ended) return
    this.set({ timeUp: this.inGrace ? 'grace' : null })
    this.watchClock()
    this.tellRunning()
  }

  /** Without anything to send, and not submitted here: until others have sent theirs. */
  private async othersFirst() {
    if (this.finishing || this.files.size > 0 || this.sendable(true).length > 0) return
    const until = othersFirst(this.state.attempt.overdue)
    const toWait = () => (this.away || this.state.ended || this.left > 0 ? 0 : this.left + until)
    // Back long after the end: every second counts, and the hand-in finds out the same.
    if (toWait() <= 0) return
    const leaving = new Promise<void>((resolve) => (this.hurry = resolve))
    // More time from the teacher, or a wrong clock here: the student goes on at once.
    const more = async () => {
      if (!(await this.isOver()) && this.left <= 0 && this.unsure) await this.sync()
    }
    if (onlineManager.isOnline())
      await Promise.race([more(), wait(Math.min(ASK_FIRST, toWait())), leaving])
    if (toWait() > 0) await Promise.race([wait(toWait()), leaving])
    this.hurry = null
  }

  /** An essay's files on their way get a moment: the API keeps those that have arrived. */
  private async filesArrive() {
    if (this.uploads.size > 0)
      await Promise.race([Promise.all([...this.uploads]), wait(FILES_ARRIVE)])
  }

  private goesOnUntil(endsAt: string) {
    this.clock.atMost(Date.parse(endsAt) - EARLY)
    this.take({ ...this.state.attempt, endsAt }, [])
  }

  /** In its grace period no answer can change any more: it can only be handed in. */
  private startGrace(quiz: Quiz) {
    const { attempt } = this.state
    const listed = quiz.attempts.find((a) => a.id === this.id)
    const grace = (this.quiz.rules.graceSeconds ?? 0) * 1000
    const graceEndsAt =
      (listed?.state === 'overdue' ? listed.endsAt : null) ??
      attempt.graceEndsAt ??
      (attempt.endsAt && new Date(Date.parse(attempt.endsAt) + grace).toISOString())
    this.take({ ...attempt, state: 'overdue', graceEndsAt }, [])
  }

  /** Its end on this phone's clock, to the second: each answer moves the clocks by a few ms. */
  private get endsHere(): number | null {
    return this.endsAt === null ? null : Math.round((Date.now() + this.left) / 1000) * 1000
  }

  /** In a quiz with a grace period, until when the student can hand it in (this phone's clock). */
  get submitBy(): number | null {
    const { endsHere } = this
    return this.hasGrace && endsHere !== null ? endsHere + this.graceAhead : null
  }

  /** Says there is an attempt to come back to, until it is over. */
  private tellRunning() {
    if (this.disposed) return
    const { attempt, ended, page, waiting } = this.state
    const runs = attempt.state === 'inProgress' || attempt.state === 'overdue'
    if (!runs || ended) return notRunning(this.cmid)
    setRunning({
      cmid: this.cmid,
      attemptId: attempt.id,
      name: this.quiz.name,
      page,
      endsAt: this.endsHere,
      timed: attempt.timed || attempt.state === 'overdue',
      waiting: waiting.size,
      overdue: attempt.overdue,
      submitBy: this.submitBy,
    })
  }

  // --- what is known ---

  /**
   * Takes what Campus Virtual answered. An answer that waits here goes on waiting: when it is sent,
   * the API knows which was given last. `newer`: the answers for which it said that another one was;
   * that one is shown, and the student's own put aside, unless they changed it again since. Any
   * other stays as the student typed it (Moodle tidies an essay's spaces and tags) while it says the
   * same. `replace`: shown as they are there now.
   */
  private take(
    info: AttemptInfo,
    read: Question[],
    { newer, replace = [] }: { newer?: Sent; replace?: number[] } = {},
  ) {
    // The answer to an earlier read can come after the end.
    if (this.disposed || this.state.ended) return
    const questions = new Map(this.state.questions)
    const drafts = new Map(this.state.drafts)
    const waiting = new Set(this.state.waiting)
    const refused = new Set(this.state.refused)
    const aside = new Map(this.state.aside)
    const gone: SaidAnswer[] = []
    let { changedElsewhere } = this.state
    for (const q of read) {
      const { slot } = q
      questions.set(slot, q)
      this.unread.delete(slot)
      this.keptAnswers.delete(slot)
      if (!this.state.uploading.has(slot)) gone.push(...this.missingFiles(q))
      const mine = drafts.get(slot)
      const theirs = draftOf(q)
      const same = mine !== undefined && sameAnswer(q, mine, theirs)
      if (!waiting.has(slot)) {
        if (!same) this.inAt.delete(slot)
        if (!same || replace.includes(slot)) drafts.set(slot, theirs)
        continue
      }
      const closed = !q.input || q.input.readOnly
      const elsewhere = newer?.get(slot) === mine
      if (!same && !closed && !elsewhere && !replace.includes(slot)) continue
      waiting.delete(slot)
      refused.delete(slot)
      this.typedAt.delete(slot)
      if (same) continue
      this.inAt.delete(slot)
      drafts.set(slot, theirs)
      changedElsewhere = true
      this.replaced++
      // It can't be answered any more: the student's own stays to be read.
      if (closed) gone.push(this.said(q, mine!))
      else if (isAnswered(q, mine!)) aside.set(slot, mine!)
    }
    this.set({ attempt: info, questions, drafts, waiting, refused, aside, changedElsewhere })
    this.lose(gone)
    const { left } = this
    if (info.state === 'overdue') {
      this.giveUp([...waiting])
      // Longer over: `afterGrace` finds out how it ended.
      this.set({ timeUp: this.leftToHandIn > 0 ? 'grace' : 'asking' })
    } else if (info.state === 'inProgress' && left > 0 && !this.ending && this.state.timeUp)
      this.set({ timeUp: null })
    this.watchClock()
    this.tellRunning()
  }

  /** Files that were on their way when the app was closed: the ones this essay doesn't have. */
  private missingFiles(q: Question): SaidAnswer[] {
    const names = this.files.get(q.slot)
    if (!names) return []
    this.files.delete(q.slot)
    const there = (q.input?.essay?.files ?? []).map((file) => file.name)
    const files = names.filter((name) => !there.includes(name))
    return files.length > 0 ? [{ slot: q.slot, number: q.number, text: null, files }] : []
  }

  /** The page the attempt is on; a sequential quiz's earlier ones are closed. */
  private takePage(read: AttemptPage) {
    const moved = read.attempt.sequential && read.page !== this.state.page
    if (moved) {
      // By the move that had no answer, or by one from another device, without them.
      if (this.went) this.unconfirmed = new Map([...(this.unconfirmed ?? []), ...this.went.sent])
      this.went = null
    }
    this.take(read.attempt, read.questions)
    if (this.disposed || this.state.ended) return
    if (read.page !== this.state.page) this.shownAt = steady()
    this.set({
      page: read.page,
      nextPage: read.nextPage,
      pages: new Map(this.state.pages).set(read.page, pageOf(read)),
    })
    if (moved) this.giveUpClosedPages()
    if (this.unconfirmed) void this.flush()
    this.tellRunning()
  }

  /**
   * The page they were on is closed and can't be read any more, but the summary says which questions
   * have an answer: one that has none didn't get it from here.
   */
  private async confirmWent() {
    const { unconfirmed } = this
    if (!unconfirmed) return
    const summary = await this.ask(() => readSummary(this.cmid, this.id))
    if (this.unconfirmed !== unconfirmed) return
    this.unconfirmed = null
    const empty = summary.questions.filter((q) => q.state === 'notAnswered').map((q) => q.slot)
    const said = (slot: number, draft: Draft) => {
      const q = this.state.questions.get(slot)
      return q ? isAnswered(q, draft) : !!this.keptSaid.get(slot)?.text
    }
    this.giveUp(
      [...unconfirmed]
        .filter(([slot, mine]) => empty.includes(slot) && said(slot, mine))
        .map(([slot]) => slot),
    )
    this.saved(unconfirmed)
    await this.keepNow()
  }

  private takeBehind(read: AttemptPage, newer?: Sent) {
    this.take(read.attempt, read.questions, { newer })
    this.set({ pages: new Map(this.state.pages).set(read.page, pageOf(read)) })
  }

  /** Answers of pages that a sequential quiz doesn't go back to. */
  private giveUpClosedPages() {
    const { waiting, questions, page } = this.state
    this.giveUp(
      [...waiting].filter(
        (slot) => questions.get(slot)?.page !== page && !this.unconfirmed?.has(slot),
      ),
    )
  }

  /** The attempt where it is now, on its own page (a sequential quiz's may have moved). */
  private async readCurrent(how: { sync?: boolean } = {}): Promise<AttemptPage> {
    const read = await this.ask(() => readPage(this.cmid, this.id, null), how)
    if (read.attempt.sequential && read.questions.length > 0) this.takePage(read)
    else this.take(read.attempt, read.questions)
    return read
  }

  /**
   * How the attempt stands, by the quiz's own page: reading that ends nothing. It may be over (handed
   * in elsewhere, or by Campus Virtual itself), in its grace period, or have more time. Says whether
   * answering is over.
   */
  private async isOver(): Promise<boolean> {
    const quiz = await readQuiz(this.cmid).catch(() => null)
    const listed = quiz?.attempts.find((a) => a.id === this.id)
    if (!quiz || !listed || this.disposed || this.state.ended) return this.state.ended !== null
    if (listed.state === 'finished' || listed.state === 'abandoned') {
      keepQuiz(quiz)
      this.end({ attemptId: this.id, state: listed.state, quiz }, new Map())
      return true
    }
    if (listed.state === 'overdue') {
      this.startGrace(quiz)
      return true
    }
    if (listed.endsAt && listed.endsAt !== this.state.attempt.endsAt)
      this.take({ ...this.state.attempt, endsAt: listed.endsAt }, [])
    return false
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
    for (const slot of slots) this.typedAt.delete(slot)
    this.set({ waiting: without(waiting, ...slots), refused: without(refused, ...slots) })
    this.lose(lost)
  }

  private lose(lost: SaidAnswer[]) {
    if (lost.length === 0 || this.disposed) return
    this.keepLost(mergeSaid(this.state.unsaved, lost))
  }

  private keepLost(unsaved: SaidAnswer[]) {
    this.set({ unsaved })
    void keepUnsaved(
      this.cmid,
      unsaved.length > 0 ? { attemptId: this.id, answers: unsaved } : null,
    )
  }

  /** These answers are in, but one that was changed again since goes on waiting. */
  private saved(sent: Sent) {
    const { drafts, waiting, refused } = this.state
    const slots = [...sent]
      .filter(([slot, draft]) => drafts.get(slot) === draft)
      .map(([slot]) => slot)
    for (const slot of slots) this.typedAt.delete(slot)
    this.set({ waiting: without(waiting, ...slots), refused: without(refused, ...slots) })
  }

  private sending = (slots: number[]): Sent =>
    new Map(slots.map((slot) => [slot, this.state.drafts.get(slot)!]))

  /**
   * These answers went with a hand-in that was answered. `leftOut` says which of them aren't in; an
   * API that doesn't say it doesn't know.
   */
  private arrived(sent: Sent, { leftOut }: Pick<Finished, 'leftOut'>) {
    this.giveUp([...sent.keys()].filter((slot) => !leftOut || leftOut.includes(slot)))
    this.saved(sent)
    for (const [slot, files] of this.files) {
      if (this.filesKept.has(slot) && leftOut && !leftOut.includes(slot)) continue
      const known = this.state.unsaved.find((one) => one.slot === slot)
      const number = this.state.questions.get(slot)?.number ?? this.keptSaid.get(slot)?.number
      this.lose([{ slot, number: number ?? null, text: known?.text ?? null, files }])
    }
    this.files.clear()
    this.filesKept.clear()
  }

  /** It is over. `sent`: the answers that went with the end; any other that waits didn't get in. */
  private end(finished: Finished, sent: Sent) {
    if (this.disposed || this.state.ended) return
    clearTimeout(this.saveTimer)
    clearTimeout(this.lastSaveTimer)
    clearTimeout(this.endTimer)
    this.arrived(sent, finished)
    this.giveUp([...this.state.waiting])
    this.set({
      attempt: { ...this.state.attempt, state: finished.state },
      aside: new Map(),
      ended: finished,
      ...(this.ending && { timeUp: finished.state === 'abandoned' ? 'abandon' : 'auto' }),
    })
    void this.keepNow()
    notRunning(this.cmid)
    this.tellOver(finished.state === 'abandoned' ? 'abandoned' : 'finished')
  }

  /** Once, wherever the student is; its own screen says it by itself. */
  private tellOver(state: 'finished' | 'abandoned') {
    if (this.isTold || this.disposed) return
    this.isTold = true
    if (!this.onScreen)
      tellEnded({ cmid: this.cmid, name: this.quiz.name, state, missing: this.state.unsaved })
  }

  // --- saving ---

  /** On the phone: what waits and when it was given, files on their way, and what was put aside. */
  private keepNow(): Promise<void> {
    if (this.disposed) return Promise.resolve()
    const { waiting, drafts, questions, aside, ended } = this.state
    const kept: Record<number, KeptAnswer> = {}
    for (const slot of waiting) {
      const draft = drafts.get(slot) ?? {}
      const typedAt = this.typedAt.get(slot)
      const q = questions.get(slot)
      kept[slot] = {
        draft,
        typedAt,
        answer: q ? answerOf(q, draft, typedAt ?? null) : this.keptAnswers.get(slot),
        said: q ? this.said(q, draft) : this.keptSaid.get(slot),
        ...(this.went?.sent.get(slot) === draft && { wentTo: this.went.to }),
        ...(this.unconfirmed?.get(slot) === draft && { wentTo: this.state.page }),
      }
    }
    for (const [slot, mine] of aside) kept[slot] = { ...kept[slot], aside: mine }
    if (!ended)
      for (const [slot, files] of this.files) {
        const q = questions.get(slot)
        const said = q ? this.said(q, drafts.get(slot) ?? {}) : this.keptSaid.get(slot)
        kept[slot] = { said, ...kept[slot], files, filesKept: this.filesKept.has(slot) }
      }
    this.tellRunning()
    return keepWaiting(this.id, kept)
  }

  setDraft(slot: number, draft: Draft) {
    if (this.over || this.inGrace) return
    this.typedAt.set(slot, this.now())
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
    // Later than this it goes with the last save, or with the end itself.
    if (this.left > this.handInFrom + LAST_SAVE + SAVE_AFTER)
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

  /**
   * The answers that wait and can go now. At the end also an essay's whose files are on their way,
   * and those of pages that weren't read again since the app was closed, as they were kept.
   */
  private sendable(atTheEnd = false): number[] {
    const { waiting, refused, questions, page } = this.state
    if (this.inGrace) return []
    return [...waiting].filter((slot) => {
      const q = questions.get(slot)
      if (!q) return atTheEnd && !this.state.attempt.sequential && this.keptAnswers.has(slot)
      return (
        !refused.has(slot) &&
        (atTheEnd || !this.held.has(slot)) &&
        (!this.state.attempt.sequential || q.page === page)
      )
    })
  }

  private answers = (slots: number[]): Answer[] =>
    slots.map((slot) => {
      const q = this.state.questions.get(slot)
      // A page handed in takes every answer on it: the ones that don't wait are as they were.
      const typedAt = this.state.waiting.has(slot) ? (this.typedAt.get(slot) ?? null) : null
      return q
        ? answerOf(q, this.state.drafts.get(slot) ?? {}, typedAt)
        : this.keptAnswers.get(slot)!
    })

  /** Sends what waits. */
  flush = (): Promise<void> => this.queue(() => this.save())

  private async save(): Promise<void> {
    // Too late: it is kept on the phone, and goes with the hand-in.
    if (this.closing || this.inGrace) return
    if (this.unread.size > 0 && onlineManager.isOnline())
      await this.readAgain([...this.unread]).catch(() => undefined)
    if ([...this.state.waiting].every((slot) => this.state.refused.has(slot))) {
      // Nothing is left to save: also when what waited was handed in with its page.
      if (this.state.save.kind !== 'saved') this.set({ save: { kind: 'saved', at: Date.now() } })
      return
    }
    if (!onlineManager.isOnline()) return this.set({ save: { kind: 'offline' } })
    const { save } = this.state
    this.set({ save: { kind: 'saving' } })
    try {
      await this.readKept()
      await this.put(this.sendable())
      // Asked again with the next save.
      await this.confirmWent().catch((error: unknown) => {
        if (error instanceof Closing) throw error
      })
      this.set({ save: { kind: 'saved', at: Date.now() } })
    } catch (error) {
      if (error instanceof Closing) return this.set({ save })
      if (saidNo(error) && (await this.isOver())) return
      this.set({ save: { kind: onlineManager.isOnline() ? 'failed' : 'offline' } })
    }
  }

  /**
   * After the app was closed: answers kept on the phone for pages that aren't read yet. A question
   * has to be read before its answer can be sent. A sequential quiz's earlier pages are closed.
   */
  private async readKept() {
    if (this.state.attempt.sequential) return this.giveUpClosedPages()
    const unread = () => [...this.state.waiting].filter((slot) => !this.state.questions.has(slot))
    if (unread().length === 0) return
    const { questions } = await this.ask(() => readSummary(this.cmid, this.id))
    const slots = unread()
    const pages = new Set(questions.filter((q) => slots.includes(q.slot)).map((q) => q.page))
    for (const at of pages) this.takeBehind(await this.ask(() => readPage(this.cmid, this.id, at)))
  }

  /** Saves these answers. One that isn't taken is marked, and the others go without it. */
  private async put(slots: number[], again = true): Promise<void> {
    if (slots.length === 0) return
    const sent = this.sending(slots)
    const given = new Map(slots.map((slot) => [slot, this.typedAt.get(slot)]))
    const areIn = () => {
      for (const [slot, at] of given) if (at) this.inAt.set(slot, at)
      this.saved(sent)
    }
    let update: AttemptUpdate
    try {
      update = await this.ask(() => saveAnswers(this.cmid, this.id, this.answers(slots)))
    } catch (error) {
      const { type, refusal, slots: named } = problemOf(error)
      if (type === WRITTEN) {
        areIn()
        return void this.keepNow()
      }
      if (!saidNo(error)) throw error
      const still = () => this.sendable().filter((slot) => sent.has(slot))
      if (type === CHANGED) {
        if (!again) throw error
        await this.readAgain(named.length > 0 ? named : slots, sent)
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
    areIn()
    this.take(update.attempt, update.questions)
    await this.keepNow()
  }

  /** Reads these questions' pages again; `newer`: of these answers, the ones named were outdated. */
  private async readAgain(slots: number[], newer?: Sent) {
    const outdated = newer && new Map([...newer].filter(([slot]) => slots.includes(slot)))
    const pages = new Set(slots.map((slot) => this.state.questions.get(slot)?.page))
    for (const page of pages)
      if (page !== undefined)
        this.takeBehind(await this.ask(() => readPage(this.cmid, this.id, page)), outdated)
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
    void this.flush()
    try {
      this.takePage(await this.ask(() => readPage(this.cmid, this.id, page)))
    } catch (error) {
      if (!saidNo(error) || !(await this.isOver())) throw error
    }
  }

  /** What is on screen as Campus Virtual has it now, once what waits is saved. */
  refresh = () => {
    const { page } = this.state
    return this.queue(async () => {
      await this.save()
      if (this.closing || !onlineManager.isOnline()) return
      if (this.state.attempt.sequential || this.inGrace) await this.readCurrent()
      else this.takeBehind(await this.ask(() => readPage(this.cmid, this.id, page)))
    }).catch(async (error: unknown) => {
      if (saidNo(error)) await this.isOver()
    })
  }

  /**
   * To the page after `from` in a sequential quiz: that one is handed in, and there's no coming
   * back. False when it stayed: pressed twice, or an answer on it was changed elsewhere or isn't
   * taken, which the student sees first.
   */
  moveOn = async (from: number): Promise<boolean> => {
    if (this.moving || from !== this.state.page || steady() - this.shownAt < STEADY) return false
    this.moving = true
    try {
      return await this.queue(() => this.next())
    } finally {
      this.moving = false
    }
  }

  private async next(again = true): Promise<boolean> {
    const { page, nextPage, pages, questions, refused } = this.state
    if (nextPage === null) return false
    const slots = (pages.get(page)?.slots ?? []).filter((slot) => {
      const input = questions.get(slot)?.input
      return input && !input.readOnly && !refused.has(slot)
    })
    /** One before this had no answer: it may have been made. */
    const before = this.went
    const went = { to: nextPage, sent: this.sending(slots) }
    if (!this.closing) {
      this.went = went
      // Before it goes: found on the next page after a restart, they are in.
      await this.keepNow()
    }
    try {
      this.takePage(
        await this.ask(() => moveForward(this.cmid, this.id, nextPage, this.answers(slots))),
      )
    } catch (error) {
      const { type, refusal, slots: named } = problemOf(error)
      // Also when it was made, and only the page it goes to couldn't be read.
      const lost = mayBeIn(error)
      // Refused, or never written: this one wasn't made.
      if (!lost && this.went === went) this.went = before
      if (error instanceof Closing) throw error
      if (!lost && type !== CHANGED && refusal !== 'notThisPage') {
        if (error instanceof ApiError && (error.status === 400 || refusal === 'questionClosed')) {
          // Saving finds out which answer isn't taken, and marks it.
          await this.save()
          if (this.state.refused.size > refused.size) return false
        } else if (saidNo(error) && (await this.isOver())) return false
        throw error
      }
      const { replaced } = this
      if (type === CHANGED) await this.readAgain(named.length > 0 ? named : slots, went.sent)
      // It may have moved all the same, or somewhere else: then its answers here didn't go.
      else await this.readCurrent().catch(() => null)
      if (this.state.page !== page) return this.movedOn()
      if (this.replaced > replaced || this.inGrace || this.state.ended) return false
      if (lost || !again) throw error
      return this.next(false)
    }
    return this.movedOn()
  }

  private movedOn() {
    this.set({ save: { kind: 'saved', at: Date.now() } })
    void this.keepNow()
    return true
  }

  // --- one question ---

  /** Runs a write about one question; the answer it came back with is the one shown. */
  private about(slot: number, write: (question: Question) => Promise<AttemptUpdate>) {
    return this.queue(async () => {
      const mine = this.state.drafts.get(slot)
      await this.save()
      const question = this.state.questions.get(slot)
      if (this.closing) throw new Closing()
      if (!question || this.state.refused.has(slot)) return
      // A newer answer from elsewhere came with the save: the student sees that one first.
      if (this.state.drafts.get(slot) !== mine) return
      try {
        const update = await this.ask(() => write(question))
        this.take(update.attempt, update.questions, { replace: [slot] })
        void this.keepNow()
      } catch (error) {
        const { type } = problemOf(error)
        if (error instanceof Closing) throw error
        if (type !== CHANGED && !mayBeIn(error)) {
          if (saidNo(error) && (await this.isOver())) return
          throw error
        }
        // It may be done, or changed elsewhere: shown as it is now, and nothing is said to be done.
        await this.readAgain([slot], mine && new Map([[slot, mine]])).catch(() => {
          throw error
        })
        if (type === CHANGED) this.set({ changedElsewhere: true })
        if (this.state.questions.get(slot)?.sequenceCheck !== question.sequenceCheck) return
        throw error
      }
    })
  }

  check = (slot: number) =>
    this.about(slot, () => checkQuestion(this.cmid, this.id, this.checked(slot)))
  private checked(slot: number) {
    const [answer] = this.answers([slot])
    return answer!
  }

  tryAgain = (slot: number) =>
    this.about(slot, (q) => tryAgain(this.cmid, this.id, slot, q.sequenceCheck))

  /**
   * An essay's files: exactly `keep` and the new `files`. They can take minutes, so everything else
   * goes on meanwhile; the essay's own text goes before them, and what is typed later waits for
   * them. Files that don't get in are named (`unsaved`).
   */
  attach = async (slot: number, keep: string[], files: PickedFile[]): Promise<void> => {
    if (this.over || this.inGrace || this.state.uploading.has(slot)) return
    this.set({ uploading: new Set(this.state.uploading).add(slot) })
    if (files.length > 0)
      this.files.set(
        slot,
        files.map((file) => file.name),
      )
    const job = this.upload(slot, keep, files)
    const settled = job.catch(() => undefined)
    this.uploads.add(settled)
    try {
      await job
    } finally {
      this.uploads.delete(settled)
      this.held.delete(slot)
      this.set({ uploading: without(this.state.uploading, slot) })
      void this.keepNow()
      if (this.state.waiting.has(slot)) this.saveSoon()
    }
  }

  private async upload(slot: number, kept: string[], files: PickedFile[]) {
    const keep = await this.withUnseen(slot, kept, files)
    await this.textFirst(slot)
    this.held.add(slot)
    const question = this.state.questions.get(slot)
    if (!question) return
    const had = question.input?.essay?.files.length ?? 0
    // With the files goes the text that is there: a later one of the student's is newer than it.
    const typedAt = this.inAt.get(slot) ?? question.savedAt ?? this.typedAt.get(slot) ?? this.now()
    const change = { sequenceCheck: question.sequenceCheck, typedAt, keep, files }
    await this.keepNow()
    try {
      const update = await this.ask(() => saveAttachments(this.cmid, this.id, slot, change), {
        withFiles: true,
      })
      this.filesAreIn(slot)
      this.take(update.attempt, update.questions)
    } catch (error) {
      if (error instanceof Closing) {
        if (error.filesKept) this.filesKept.add(slot)
        // Else they don't get in any more: the hand-in says so.
        else throw error
        return
      }
      const { type } = problemOf(error)
      if (type === WRITTEN) {
        this.filesAreIn(slot)
        this.unread.add(slot)
        // Else the student hears that they are in, and can't be shown yet.
        await this.readAgain([slot]).catch(() => {
          throw error
        })
        return
      }
      // The hand-in names them.
      if (this.over) return
      // The student hears of it now, and can add them again.
      const failed = () => {
        this.files.delete(slot)
        throw error
      }
      if (type !== CHANGED && !mayBeIn(error)) {
        if (saidNo(error) && (await this.isOver())) return
        return failed()
      }
      this.unread.add(slot)
      await this.readAgain([slot]).catch(() => undefined)
      const now = this.filesOf(slot).length
      if (now !== keep.length + files.length || now === had) return failed()
      this.filesAreIn(slot)
    }
  }

  private filesOf = (slot: number) => this.state.questions.get(slot)?.input?.essay?.files ?? []

  /**
   * The files to keep. Some may have gone in that couldn't be read since: the student didn't see
   * them, so they stay too. While they still can't be read, nothing goes that would replace them.
   */
  private async withUnseen(slot: number, keep: string[], files: PickedFile[]) {
    if (!this.unread.has(slot)) return keep
    /** By name: read again, they may have other ids. */
    const seen = new Map(this.filesOf(slot).map((file) => [file.name, keep.includes(file.fileId)]))
    try {
      await this.readAgain([slot])
    } catch (error) {
      this.files.delete(slot)
      throw error
    }
    const again = files.map((file) => file.name)
    return this.filesOf(slot)
      .filter(({ name }) => seen.get(name) ?? !again.includes(name))
      .map((file) => file.fileId)
  }

  /**
   * The essay's text as it was when its files were added: in before they go, or they don't go. Sent
   * after them it could lose against the older text that they were saved with.
   */
  private async textFirst(slot: number) {
    const typed = this.typedAt.get(slot)
    const isIn = () =>
      typed === undefined ||
      !this.state.waiting.has(slot) ||
      this.state.refused.has(slot) ||
      (this.inAt.get(slot) ?? '') >= typed
    for (let tries = 0; tries < 2 && !isIn(); tries++) await this.flush()
    if (isIn() || this.closing) return
    this.files.delete(slot)
    throw new Error("the essay's text couldn't be saved")
  }

  private filesAreIn(slot: number) {
    this.files.delete(slot)
    // Said to be missing earlier, and added again.
    const unsaved = this.state.unsaved.filter((one) => one.slot !== slot || one.text !== null)
    if (unsaved.length < this.state.unsaved.length) this.keepLost(unsaved)
  }

  /** Shown at once; Campus Virtual's answer settles it. */
  flag = (slot: number, flagged: boolean) => {
    const show = (on: boolean) => {
      const q = this.state.questions.get(slot)
      if (q) this.set({ questions: new Map(this.state.questions).set(slot, { ...q, flagged: on }) })
    }
    show(flagged)
    return this.queue(async () => {
      try {
        const update = await this.ask(() => flagQuestion(this.cmid, this.id, slot, flagged))
        this.take(update.attempt, update.questions)
      } catch (error) {
        // Seconds before the end a flag is of no use to anyone any more.
        if (error instanceof Closing || fateOf(error) === 'made') return
        show(!flagged)
        throw error
      }
    })
  }

  // --- handing in ---

  /** Every question and how it stands; null so near the end that only the hand-in is left. */
  summary = (): Promise<AttemptSummary | null> =>
    this.queue(async () => {
      await this.save()
      return this.ask(() => readSummary(this.cmid, this.id))
    }).catch((error: unknown) => {
      if (error instanceof Closing) return null
      throw error
    })

  private send(slots: number[], how: { confirm: boolean; timeUp: boolean }) {
    const filesKept = [...this.filesKept]
    return finishAttempt(this.cmid, this.id, {
      ...how,
      answers: this.answers(slots),
      ...(filesKept.length > 0 && { filesKept }),
    })
  }

  /** The last question before handing in is on screen: `finish` counts from a moment after this. */
  askFinish() {
    this.askedAt = steady()
  }

  /**
   * Hands it in, once: after its last question was on screen for a moment, so a double tap on the one
   * before isn't an answer to it (`notYet`; also while it is on its way). `changed`: it stayed,
   * because an answer was changed elsewhere and the student sees that one first. `uploading`: an
   * essay's files aren't there yet, and would be missing.
   */
  finish = async (): Promise<'done' | 'changed' | 'uploading' | 'notYet'> => {
    if (this.finishing || this.askedAt === null || steady() - this.askedAt < STEADY) return 'notYet'
    if (this.state.uploading.size > 0 && !this.closing) return 'uploading'
    const { askedAt } = this
    this.finishing = true
    this.askedAt = null
    try {
      return await this.queue(() => this.handIn())
    } catch (error) {
      // The question is still on screen: the next tap is an answer to it.
      this.askedAt = askedAt
      throw error
    } finally {
      this.finishing = false
    }
  }

  private async handIn(): Promise<'done' | 'changed'> {
    const { replaced } = this
    // Also finds out which answers aren't taken: they are left out.
    await this.save()
    for (let tries = 0; ; tries++) {
      if (this.state.ended) return 'done'
      if (this.replaced > replaced) return 'changed'
      // So near the end that nothing may look at it first: as at the end itself.
      const timeUp = this.closing
      if (timeUp) await this.filesArrive()
      const slots = this.sendable(timeUp)
      const sent = this.sending(slots)
      try {
        this.end(await this.send(slots, { confirm: true, timeUp }), sent)
        return 'done'
      } catch (error) {
        const { type, refusal, slots: named } = problemOf(error)
        if (tries < 2 && type === CHANGED) await this.readAgain(named, sent).catch(() => undefined)
        // Answers can't change any more, but it can be handed in.
        else if (tries < 2 && refusal === 'overdue') await this.isOver()
        // It may be in, or it is and couldn't be read; asked again, it says so.
        else if (tries < (type === WRITTEN ? 3 : 1) && !saidNo(error)) await wait(1000 * 2 ** tries)
        else if ((await this.isOver()) && this.state.ended) return 'done'
        else throw error
      }
    }
  }
}

// --- the ones that are running ---

const sessions = new Map<number, AttemptSession>()
const watchers = new Set<() => void>()
/** Changes when a student signs out: what was begun for them before that goes no further. */
let student = {}
function setSession(cmid: number, next: AttemptSession | null) {
  const before = sessions.get(cmid)
  if (before !== next) before?.dispose()
  if (next) sessions.set(cmid, next)
  else sessions.delete(cmid)
  for (const changed of watchers) changed()
}

/**
 * Opens an attempt that was just started or continued (asked for at `askedAt`, `steady`), with what
 * this phone kept of it. Null: the student signed out meanwhile.
 */
export async function openSession(
  quiz: Quiz,
  start: AttemptPage,
  askedAt: number,
  whose = student,
): Promise<AttemptSession | null> {
  const { id } = start.attempt
  const [kept, unsaved] = await Promise.all([readWaiting(id), readUnsaved(quiz.cmid, id)])
  if (whose !== student) return null
  const open = sessions.get(quiz.cmid)
  if (open && open.id === id && !open.state.ended) return open
  const session = new AttemptSession(quiz, start, kept, unsaved, askedAt)
  setSession(quiz.cmid, session)
  // The quiz's own screen, under this one, offers to go on instead of to start.
  void queryClient.invalidateQueries({ queryKey: quizKey(quiz.cmid), exact: true })
  return session
}

/** What was kept of an attempt that ended without it, in words. `leftOut`: only these didn't get in. */
function lostOf(kept: Record<number, KeptAnswer>, leftOut?: number[]): SaidAnswer[] {
  return Object.entries(kept).flatMap(([key, { draft, answer, said, files, filesKept }]) => {
    const slot = Number(key)
    const isLeftOut = !leftOut || leftOut.includes(slot)
    const text = draft && (!answer || isLeftOut) ? (said?.text ?? '') : null
    const missing = files && (!filesKept || isLeftOut) ? { files } : {}
    if (text === null && !missing.files) return []
    return [{ slot, number: said?.number ?? null, text, ...missing }]
  })
}

async function keepLostOf(
  { cmid, id }: { cmid: number; id: number },
  kept: Record<number, KeptAnswer>,
  leftOut?: number[],
): Promise<SaidAnswer[]> {
  const before = await readUnsaved(cmid, id)
  const lost = lostOf(kept, leftOut)
  const answers = lost.length > 0 ? mergeSaid(before, lost) : before
  if (lost.length > 0) await keepUnsaved(cmid, { attemptId: id, answers })
  await keepWaiting(id, {})
  return answers
}

/**
 * The attempt can only be handed in any more, after the app was closed: ended when its time is up,
 * with the answers kept on the phone; without any, other devices go first. False when it goes on: it
 * has more time, or a grace period.
 */
async function endLate(quiz: Quiz, attempt: QuizAttempt, whose: object): Promise<boolean> {
  const { cmid } = quiz
  const { id } = attempt
  const kept = await readWaiting(id)
  const { answers, filesKept } = toHandIn(kept)
  // By this phone's clock as the server's was last known here, or as the quiz says it now: the later
  // one, since there may be more time since. Either can be wrong: the end is at most this far away,
  // and if it isn't there yet, the API says so.
  const last = runningQuizzes().find((one) => one.attemptId === id)
  const endsAt = Math.max(last?.endsAt ?? 0, attempt.endsAt ? Date.parse(attempt.endsAt) : 0)
  const left = Math.min(HAND_IN, endsAt - Date.now())
  if (left > 0) await wait(left)
  if (answers.length + filesKept.length === 0)
    // Campus Virtual hides the rule of a quiz that has closed.
    await untilLeaving(othersFirst(quiz.rules.overdue ?? last?.overdue) + Math.min(0, left))
  /** An answer was refused: the attempt ends without them. */
  let bare = false
  let lost = 0
  for (let tries = 0; whose === student; tries++) {
    try {
      const finished = await finishAttempt(cmid, id, {
        confirm: false,
        timeUp: true,
        answers: bare ? [] : answers,
        ...(filesKept.length > 0 && { filesKept }),
      })
      if (whose !== student) return true
      const missing = await keepLostOf({ cmid, id }, kept, bare ? undefined : finished.leftOut)
      if (finished.state === 'overdue') return false
      notRunning(cmid)
      const state = finished.state === 'abandoned' ? 'abandoned' : 'finished'
      if (whose === student) tellEnded({ cmid, name: quiz.name, state, missing })
      return true
    } catch (error) {
      const { refusal } = problemOf(error)
      // Its last seconds: the answers go once they are over.
      if (refusal === 'timeNotUp' && tries < 15) await wait(1000)
      else if (refusal !== null) return false
      else if (!bare && error instanceof ApiError && [400, 409, 422].includes(error.status))
        bare = true
      // It may be in: asked again, it says what isn't.
      else if (!saidNo(error) && onlineManager.isOnline() && lost < 4)
        await wait(1000 * 2 ** lost++)
      else throw error
    }
  }
  return true
}

/** What was kept of an attempt, as it goes with its hand-in. */
function toHandIn(kept: Record<number, KeptAnswer>) {
  const answers = Object.values(kept)
    .filter((one) => one.draft)
    .map((one) => one.answer)
    .filter((answer) => answer !== undefined)
  const filesKept = Object.keys(kept)
    .map(Number)
    .filter((slot) => kept[slot]?.filesKept)
  return { answers, filesKept }
}

/**
 * Of an attempt that is over, what was kept and isn't in. Its hand-in may have gone out from here
 * without a reply: asked again, the API says what it left out, and changes nothing. Undefined: it
 * can't be asked, so nobody knows.
 */
async function leftOutOf(cmid: number, id: number, kept: Record<number, KeptAnswer>) {
  const { answers, filesKept } = toHandIn(kept)
  if (answers.length + filesKept.length === 0) return undefined
  return finishAttempt(cmid, id, {
    confirm: false,
    timeUp: true,
    answers,
    ...(filesKept.length > 0 && { filesKept }),
  }).then(
    (finished) => finished.leftOut,
    () => undefined,
  )
}

/**
 * Continues the attempt that runs on Campus Virtual, after the app was closed; false when there is
 * none any more. Never starts one: that is the quiz's own screen's to ask. The quiz itself is read
 * first: that ends nothing, and says whether the attempt can still be continued.
 */
export async function resumeSession(cmid: number, password: string | null): Promise<boolean> {
  if (sessionOf(cmid)) return true
  const whose = student
  await recallRunning()
  let quiz = await readQuiz(cmid)
  if (whose !== student) return false
  if (sessionOf(cmid)) return true
  let attempt = openAttempt(quiz)
  if (attempt && takenHere(quiz) && attempt.state === 'inProgress' && attempt.handIn) {
    if (await endLate(quiz, attempt, whose)) return false
    quiz = await readQuiz(cmid)
    attempt = openAttempt(quiz)
  }
  if (whose !== student) return false
  if (!attempt || !takenHere(quiz)) {
    // Over meanwhile, or taken on Campus Virtual: what still waited didn't get in.
    keepQuiz(quiz)
    await foundOver(quiz)
    if (attempt) notRunning(cmid)
    return false
  }
  const last = runningQuizzes().find((one) => one.attemptId === attempt.id)
  let page: AttemptPage
  const askedAt = steady()
  try {
    ;({ page } = await startAttempt(cmid, password, false))
  } catch (error) {
    if (problemOf(error).type !== ONLY_HAND_IN) throw error
    // Its last seconds began just now, or those of its grace period.
    if (attempt.state === 'inProgress' && (await endLate(quiz, attempt, whose))) return false
    page = lastSeconds(quiz, attempt, last)
  }
  const session = await openSession(quiz, page, askedAt, whose)
  // Back to the page the student was on, where the quiz lets them.
  if (session && last && last.page !== page.page && !page.attempt.sequential)
    await session.goTo(last.page).catch(() => undefined)
  return session !== null
}

const openAttempt = (quiz: Quiz) =>
  quiz.attempts.find((a) => a.state === 'inProgress' || a.state === 'overdue')

/**
 * An attempt at the end of its grace period, or up to a minute after it: nothing of it can be read,
 * but it can be handed in. How much is left this phone knows (`last`): seconds at most, or none.
 */
function lastSeconds(quiz: Quiz, attempt: QuizAttempt, last?: RunningQuiz): AttemptPage {
  const { rules } = quiz
  const end = attempt.endsAt ? Date.parse(attempt.endsAt) : Date.now()
  const left = Math.min(HAND_IN, (last?.submitBy ?? end) - Date.now())
  const endsAt = new Date(end).toISOString()
  const info: AttemptInfo = {
    id: attempt.id,
    quizId: quiz.id,
    number: attempt.number,
    state: 'overdue',
    startedAt: attempt.startedAt,
    endsAt,
    graceEndsAt: endsAt,
    timed: true,
    overdue: rules.overdue,
    sequential: rules.sequential === true,
    pageCount: 1,
    currentPage: 0,
    serverTime: new Date(end - left).toISOString(),
  }
  return { attempt: info, page: 0, nextPage: null, questions: [] }
}

/**
 * The quiz as read just now or earlier: an attempt that the phone still knows as running and that is
 * over there ended meanwhile, without what was kept for it. One that isn't listed began after that
 * was read.
 */
export async function foundOver(quiz: Quiz) {
  const { cmid } = quiz
  // An open session finds out by itself.
  if (sessions.has(cmid)) return
  await recallRunning()
  const last = runningQuizzes().find((one) => one.cmid === cmid)
  const listed = quiz.attempts.find((a) => a.id === last?.attemptId)
  if (!last || (listed?.state !== 'finished' && listed?.state !== 'abandoned')) return
  const id = last.attemptId
  if (closingUp.has(id)) return
  closingUp.add(id)
  const whose = student
  try {
    const kept = await readWaiting(id)
    const leftOut = await leftOutOf(cmid, id, kept)
    if (whose !== student) return
    const missing = await keepLostOf({ cmid, id }, kept, leftOut)
    if (whose !== student) return
    notRunning(cmid)
    tellEnded({ cmid, name: quiz.name, state: listed.state, missing })
  } finally {
    closingUp.delete(id)
  }
}
const closingUp = new Set<number>()

/** Waits, but no longer than the app is in front: behind another one nothing runs. */
function untilLeaving(ms: number): Promise<void> {
  if (ms <= 0 || AppState.currentState !== 'active') return Promise.resolve()
  return new Promise((resolve) => {
    const stop = () => {
      clearTimeout(timer)
      app.remove()
      resolve()
    }
    const timer = setTimeout(stop, ms)
    const app = AppState.addEventListener('change', (state) => {
      if (state !== 'active') stop()
    })
  })
}

const resuming = new Set<number>()
/** Tried again after this long; then every so often, as the last one says. */
const PAUSES = [2000, 5000, 10_000, 20_000, 30_000]
/** When it can't be gone on with for now: it asks for the quiz's password, or is refused. */
const LONG_PAUSE = 5 * 60_000

/**
 * From the app's start: goes on with every attempt that has an end or answers that wait, so they are
 * sent and it is handed in on time without the student having to open it. Tried until it worked, or
 * it is over: again after a pause, and each time the connection or the app comes back. Returns what
 * stops it.
 */
export function sendKept(): () => void {
  let stopped = false
  const tries = new Map<number, number>()
  const timers = new Map<number, ReturnType<typeof setTimeout>>()
  const resume = async ({ cmid, attemptId, endsAt }: RunningQuiz) => {
    const kept = endsAt === null ? Object.values(await readWaiting(attemptId)) : []
    if (endsAt !== null || kept.some((one) => one.draft)) await resumeSession(cmid, null)
  }
  const later = ({ cmid, endsAt }: RunningQuiz, error: unknown) => {
    const n = tries.get(cmid) ?? 0
    tries.set(cmid, n + 1)
    let pause = PAUSES[Math.min(n, PAUSES.length - 1)]!
    if (saidNo(error)) {
      // Not before its end, when no password is needed any more to hand it in.
      const left = endsAt === null ? Infinity : endsAt - Date.now()
      pause = left > 0 ? Math.min(LONG_PAUSE, left) : LONG_PAUSE
    }
    clearTimeout(timers.get(cmid))
    timers.set(cmid, setTimeout(go, pause))
  }
  const go = () => {
    if (stopped || !onlineManager.isOnline()) return
    for (const running of runningQuizzes()) {
      const { cmid } = running
      if (sessions.has(cmid) || resuming.has(cmid)) continue
      resuming.add(cmid)
      void resume(running)
        .then(() => tries.delete(cmid))
        .catch(async (error: unknown) => {
          if (stopped) return
          if (!(error instanceof ApiError && error.status === 404)) return later(running, error)
          // The quiz is gone: what was answered stays to be read.
          notRunning(cmid)
          const id = running.attemptId
          await keepLostOf({ cmid, id }, await readWaiting(id))
        })
        .finally(() => resuming.delete(cmid))
    }
  }
  void recallRunning().then(go)
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'active') go()
  })
  const online = onlineManager.subscribe(go)
  return () => {
    stopped = true
    for (const timer of timers.values()) clearTimeout(timer)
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
  student = {}
  forgetEnded()
  for (const cmid of [...sessions.keys()]) setSession(cmid, null)
}
