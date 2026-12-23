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
import { answerOf, draftOf, sameAnswer, type Draft } from './draft'
import {
  keepWaiting,
  notRunning,
  readWaiting,
  runningQuiz,
  setRunning,
  type RunningQuiz,
} from './kept'

/** Saved this long after the last change, and every minute while something waits. */
const SAVE_AFTER = 3000
const SAVE_EVERY = 60_000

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
  save: { kind: 'saved'; at: number | null } | { kind: 'saving' | 'offline' | 'failed' }
  /** The server's clock minus this phone's: the attempt is timed by the server's. */
  offset: number
  /** An answer was changed somewhere else, and that one is shown now. */
  changedElsewhere: boolean
  /**
   * Its time ran out: being handed in, handed in by the quiz, time left to hand it in, too late, or
   * no internet to ask.
   */
  timeUp: 'ending' | 'auto' | 'grace' | 'abandon' | 'offline' | null
  /** It is over, here or elsewhere. */
  ended: Finished | null
}

const pageOf = (read: AttemptPage) => ({
  slots: read.questions.map((q) => q.slot),
  next: read.nextPage,
})

/**
 * An attempt in progress (`mobile-d/05` §5.1; the web's `useAttempt`), outside any screen: the
 * student can go elsewhere in the app, and it goes on saving and ends on time. Answers are saved
 * 3 s after a change, on a page change, when the app goes to the background and every minute while
 * any waits; what waits is kept on the phone too. Writes go one after the other. The server's clock
 * times it. An answer that was changed elsewhere meanwhile is shown as it is there, unless what is
 * there is what this phone sent and heard no answer to.
 */
export class AttemptSession {
  state: AttemptState
  private listeners = new Set<() => void>()
  /** The writes, one after the other. */
  private last: Promise<unknown> = Promise.resolve()
  /** What was last sent for a question, until an answer says it arrived. */
  private sent = new Map<number, Draft>()
  private saveTimer: ReturnType<typeof setTimeout> | undefined
  private keepTimer: ReturnType<typeof setTimeout> | undefined
  private endTimer: ReturnType<typeof setTimeout> | undefined
  private every: ReturnType<typeof setInterval>
  private stops: (() => void)[]
  private ending = false
  private disposed = false

  constructor(
    readonly quiz: Quiz,
    start: AttemptPage,
    kept: Record<number, Draft>,
  ) {
    this.state = {
      attempt: start.attempt,
      page: start.page,
      nextPage: start.nextPage,
      questions: new Map(start.questions.map((q) => [q.slot, q])),
      pages: new Map([[start.page, pageOf(start)]]),
      drafts: new Map([
        ...start.questions.map((q): [number, Draft] => [q.slot, draftOf(q)]),
        ...Object.entries(kept).map(([slot, draft]): [number, Draft] => [Number(slot), draft]),
      ]),
      waiting: new Set(Object.keys(kept).map(Number)),
      save: { kind: 'saved', at: null },
      offset: Date.parse(start.attempt.serverTime) - Date.now(),
      changedElsewhere: false,
      timeUp: null,
      ended: null,
    }
    this.every = setInterval(() => {
      if (this.state.waiting.size > 0) void this.flush()
    }, SAVE_EVERY)
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') this.watchClock()
      else {
        clearTimeout(this.keepTimer)
        this.keepNow()
      }
      void this.flush()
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
    this.watchClock()
    this.tellRunning()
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

  /** Stops everything; what waits stays kept on the phone. */
  dispose() {
    this.disposed = true
    clearTimeout(this.saveTimer)
    clearTimeout(this.keepTimer)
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

  private watchClock() {
    clearTimeout(this.endTimer)
    if (this.disposed || this.state.ended || this.endsAt === null) return
    const left = this.endsAt - (Date.now() + this.state.offset)
    if (left > 2_147_000_000) return
    this.endTimer = setTimeout(() => void this.outOfTime(), Math.max(0, left))
  }

  /** Time's up: locked, then ended as the quiz says (handed in, a grace period, or not counted). */
  private async outOfTime() {
    if (this.ending || this.state.ended) return
    if (this.state.attempt.state === 'overdue') {
      // The grace period ran out too.
      this.set({ timeUp: 'abandon' })
      this.tellRunning()
      return
    }
    this.ending = true
    this.set({ timeUp: 'ending' })
    for (let i = 0; i < 6; i++) {
      if (!onlineManager.isOnline()) break
      try {
        const finished = await this.finish({ timeUp: true })
        this.ending = false
        this.set({
          timeUp:
            finished.state === 'overdue'
              ? 'grace'
              : finished.state === 'abandoned'
                ? 'abandon'
                : 'auto',
        })
        return
      } catch (error) {
        // A moment early by Campus Virtual's clock: asked again shortly.
        if (problemOf(error).refusal !== 'timeNotUp') break
        await new Promise((resolve) => setTimeout(resolve, 2000))
      }
    }
    this.ending = false
    // Campus Virtual ends it by itself, with what it last saved.
    this.set({ timeUp: 'offline' })
  }

  /** Says there is an attempt to come back to, until it is over. */
  private tellRunning() {
    const { attempt, ended, timeUp, offset } = this.state
    const runs = attempt.state === 'inProgress' || attempt.state === 'overdue'
    if (!runs || ended || timeUp === 'abandon') return notRunning(this.cmid)
    setRunning({
      cmid: this.cmid,
      attemptId: attempt.id,
      name: this.quiz.name,
      page: this.state.page,
      endsAt: this.endsAt === null ? null : this.endsAt - offset,
      timed: attempt.timed || attempt.state === 'overdue',
    })
  }

  // --- what is known ---

  /**
   * Takes what Campus Virtual answered. The student's own drafts stay as they typed them (Moodle
   * tidies an essay's spaces and tags), except for the slots in `replace` and the ones it says
   * something else about.
   */
  private take(info: AttemptInfo, read: Question[], replace: Iterable<number> = []) {
    const questions = new Map(this.state.questions)
    const drafts = new Map(this.state.drafts)
    const waiting = new Set(this.state.waiting)
    const over = new Set(replace)
    for (const slot of over) waiting.delete(slot)
    for (const q of read) {
      questions.set(q.slot, q)
      const mine = drafts.get(q.slot)
      const theirs = draftOf(q)
      if (!mine || over.has(q.slot) || (!waiting.has(q.slot) && !sameAnswer(q, mine, theirs)))
        drafts.set(q.slot, theirs)
    }
    this.set({
      attempt: info,
      offset: Date.parse(info.serverTime) - Date.now(),
      questions,
      drafts,
      waiting,
    })
    this.watchClock()
    this.tellRunning()
  }

  private takePage(read: AttemptPage, replace: Iterable<number> = []) {
    this.take(read.attempt, read.questions, replace)
    this.set({
      page: read.page,
      nextPage: read.nextPage,
      pages: new Map(this.state.pages).set(read.page, pageOf(read)),
    })
    this.tellRunning()
  }

  /**
   * A write was refused, or got no answer: the attempt may be over (handed in elsewhere, or by Campus
   * Virtual itself). Says whether it is.
   */
  private async isOver(): Promise<boolean> {
    const quiz = await readQuiz(this.cmid).catch(() => null)
    const attempt = quiz?.attempts.find((a) => a.id === this.id)
    if (!quiz || !attempt || (attempt.state !== 'finished' && attempt.state !== 'abandoned'))
      return false
    keepQuiz(quiz)
    this.end({ attemptId: this.id, state: attempt.state, quiz })
    return true
  }

  private end(finished: Finished) {
    clearTimeout(this.endTimer)
    clearTimeout(this.saveTimer)
    this.set({
      attempt: { ...this.state.attempt, state: finished.state },
      waiting: new Set(),
      ended: finished,
    })
    this.keepNow()
    notRunning(this.cmid)
  }

  // --- saving ---

  private keepNow() {
    const { waiting, drafts } = this.state
    void keepWaiting(
      this.id,
      Object.fromEntries([...waiting].map((slot) => [slot, drafts.get(slot) ?? {}])),
    )
  }

  setDraft(slot: number, draft: Draft) {
    if (this.state.ended) return
    this.set({
      drafts: new Map(this.state.drafts).set(slot, draft),
      waiting: new Set(this.state.waiting).add(slot),
    })
    clearTimeout(this.keepTimer)
    this.keepTimer = setTimeout(() => this.keepNow(), 400)
    clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => void this.flush(), SAVE_AFTER)
  }

  /** Sends every answer that waits; true when none does any more. */
  flush = (): Promise<boolean> => this.queue(() => this.save())

  /**
   * After the app was closed: answers kept on the phone for pages that aren't read yet. A question
   * has to be read before its answer can be sent.
   */
  private async readKept() {
    const unread = () => [...this.state.waiting].filter((slot) => !this.state.questions.has(slot))
    if (unread().length === 0) return
    const { questions } = await readSummary(this.cmid, this.id)
    const slots = unread()
    const pages = new Set(questions.filter((q) => slots.includes(q.slot)).map((q) => q.page))
    for (const page of pages) {
      const read = await readPage(this.cmid, this.id, page)
      this.take(read.attempt, read.questions)
      this.set({ pages: new Map(this.state.pages).set(page, pageOf(read)) })
    }
  }

  private async save(retry = true): Promise<boolean> {
    if (this.state.waiting.size === 0 || this.state.ended) {
      // Nothing is left to save: also when what waited was handed in with its page, or changed elsewhere.
      if (this.state.save.kind !== 'saved') this.set({ save: { kind: 'saved', at: Date.now() } })
      return true
    }
    if (!onlineManager.isOnline()) {
      this.set({ save: { kind: 'offline' } })
      return false
    }
    const all = await this.readKept().then(
      () => true,
      () => false,
    )
    const { waiting, drafts, questions } = this.state
    const slots = [...waiting].filter((slot) => questions.has(slot))
    if (slots.length === 0) {
      if (!all) this.set({ save: { kind: 'failed' } })
      return all
    }
    const sending = new Map(slots.map((slot) => [slot, drafts.get(slot) ?? {}]))
    this.set({ save: { kind: 'saving' } })
    try {
      const update = await saveAnswers(
        this.cmid,
        this.id,
        slots.map((slot) => answerOf(questions.get(slot)!, sending.get(slot)!)),
      )
      // Only what didn't change again on its way is saved.
      const left = new Set(this.state.waiting)
      for (const [slot, draft] of sending) {
        this.sent.delete(slot)
        if (this.state.drafts.get(slot) === draft) left.delete(slot)
      }
      this.set({ waiting: left, save: { kind: 'saved', at: Date.now() } })
      this.take(update.attempt, update.questions)
      this.keepNow()
      return left.size === 0
    } catch (error) {
      if (mayHaveHappened(error)) for (const [slot, draft] of sending) this.sent.set(slot, draft)
      const problem = problemOf(error)
      if (problem.type === 'campus-virtual-quiz-changed' && retry) {
        const elsewhere = await this.reconcile(problem.slots.length > 0 ? problem.slots : slots)
        if (elsewhere !== null) return this.save(false)
      }
      if (error instanceof ApiError && error.status < 500 && (await this.isOver())) return true
      this.set({ save: { kind: onlineManager.isOnline() ? 'failed' : 'offline' } })
      return false
    }
  }

  /**
   * Campus Virtual has newer answers for these questions. When they are what this phone sent
   * without hearing back, the student's go on from there; otherwise the newer ones are shown.
   * Null: they couldn't be read.
   */
  private async reconcile(slots: number[]): Promise<boolean | null> {
    const pages = new Set(slots.map((slot) => this.state.questions.get(slot)?.page))
    let elsewhere = false
    for (const page of pages) {
      if (page === undefined) continue
      const read = await readPage(this.cmid, this.id, page).catch(() => null)
      if (!read) return null
      const others = read.questions.filter((q) => {
        if (!slots.includes(q.slot)) return false
        const sent = this.sent.get(q.slot)
        return !(sent && sameAnswer(q, sent, draftOf(q)))
      })
      if (others.length > 0) elsewhere = true
      this.take(
        read.attempt,
        read.questions,
        others.map((q) => q.slot),
      )
    }
    if (elsewhere) this.set({ changedElsewhere: true })
    return elsewhere
  }

  dismissChanged = () => this.set({ changedElsewhere: false })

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
      this.takePage(await readPage(this.cmid, this.id, page))
    } catch (error) {
      if (mayHaveHappened(error) || !(await this.isOver())) throw error
    }
  }

  /** The page on screen as Campus Virtual has it now, once what waits is saved. */
  refresh = () => {
    const { page } = this.state
    return this.queue(async () => {
      await this.save()
      if (this.state.ended || !onlineManager.isOnline()) return
      const read = await readPage(this.cmid, this.id, page)
      this.take(read.attempt, read.questions)
      this.set({ pages: new Map(this.state.pages).set(page, pageOf(read)) })
    }).catch(async (error: unknown) => {
      if (!mayHaveHappened(error)) await this.isOver()
    })
  }

  /** To the next page of a sequential quiz: this one is handed in, and there's no coming back. */
  moveOn = () =>
    this.queue(async () => {
      const { page, nextPage, pages, questions, drafts } = this.state
      if (nextPage === null) return
      const slots = pages.get(page)?.slots ?? []
      const answers = slots
        .map((slot) => questions.get(slot)!)
        .filter((q) => q.input && !q.input.readOnly)
        .map((q) => answerOf(q, drafts.get(q.slot) ?? {}))
      let read: AttemptPage
      try {
        read = await moveForward(this.cmid, this.id, nextPage, answers)
      } catch (error) {
        if (!mayHaveHappened(error)) {
          if (await this.isOver()) return
          throw error
        }
        // No answer: it may have moved all the same, and then it is on the next page.
        read = await readPage(this.cmid, this.id, nextPage).catch(() => {
          throw error
        })
      }
      const waiting = new Set(this.state.waiting)
      for (const slot of slots) waiting.delete(slot)
      // Its answers went with the page, also when saving them before had failed.
      this.set({ waiting, save: { kind: 'saved', at: Date.now() } })
      this.takePage(read)
      this.keepNow()
    })

  // --- one question ---

  /** Runs a write about one question; the answer it came back with is the one shown. */
  private about(slot: number, write: (question: Question) => Promise<AttemptUpdate>) {
    return this.queue(async () => {
      await this.save()
      const question = this.state.questions.get(slot)
      if (!question || this.state.ended) return
      try {
        const update = await write(question)
        this.take(update.attempt, update.questions, [slot])
        this.keepNow()
      } catch (error) {
        const problem = problemOf(error)
        if (problem.type === 'campus-virtual-quiz-changed' || mayHaveHappened(error)) {
          // It may be done, or changed elsewhere: shown as it is now, and nothing is said to be done.
          const read = await readPage(this.cmid, this.id, question.page).catch(() => null)
          if (read) this.take(read.attempt, read.questions)
          if (read && problem.type) this.set({ changedElsewhere: true })
          const now = this.state.questions.get(slot)
          if (now && now.sequenceCheck !== question.sequenceCheck) return
        } else if (await this.isOver()) return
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

  /** An essay's files: exactly `keep` and the new `files`, saved with its text. */
  attach = (slot: number, keep: string[], files: PickedFile[]) =>
    this.about(slot, (q) =>
      saveAttachments(this.cmid, this.id, slot, {
        sequenceCheck: q.sequenceCheck,
        text:
          q.input?.essay?.format === 'none' ? undefined : (this.state.drafts.get(slot)?.text ?? ''),
        keep,
        files,
      }),
    )

  /** Shown at once; Campus Virtual's answer settles it. */
  flag = (slot: number, flagged: boolean) => {
    const show = (on: boolean) => {
      const q = this.state.questions.get(slot)
      if (q) this.set({ questions: new Map(this.state.questions).set(slot, { ...q, flagged: on }) })
    }
    show(flagged)
    return this.queue(async () => {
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

  /**
   * Hands it in (the student confirmed twice), or ends it because its time ran out: what waits goes
   * with it. Without an answer, the quiz is read again: it may be in.
   */
  async finish({ timeUp }: { timeUp: boolean }): Promise<Finished> {
    // The time doesn't wait for a save that is on its way.
    const send = async () => {
      await this.readKept().catch(() => undefined)
      const { waiting, questions, drafts } = this.state
      const answers = [...waiting]
        .filter((slot) => questions.has(slot))
        .map((slot) => answerOf(questions.get(slot)!, drafts.get(slot) ?? {}))
      return finishAttempt(this.cmid, this.id, { confirm: !timeUp, timeUp, answers })
    }
    let finished: Finished
    try {
      finished = await (timeUp ? send() : this.queue(send))
    } catch (error) {
      if ((await this.isOver()) && this.state.ended) return this.state.ended
      throw error
    }
    if (finished.state === 'overdue') {
      // The grace period: read again for its end.
      this.set({ attempt: { ...this.state.attempt, state: 'overdue' }, waiting: new Set() })
      const read = await readPage(this.cmid, this.id, this.state.page).catch(() => null)
      if (read) this.take(read.attempt, read.questions)
      this.keepNow()
    } else this.end(finished)
    return finished
  }
}

// --- the one that is running ---

let current: AttemptSession | null = null
const watchers = new Set<() => void>()
function setCurrent(next: AttemptSession | null) {
  if (current !== next) current?.dispose()
  current = next
  for (const changed of watchers) changed()
}

/** Opens an attempt that was just started or continued, with the answers kept on this phone. */
export async function openSession(quiz: Quiz, start: AttemptPage) {
  if (current && current.cmid !== quiz.cmid) await current.flush().catch(() => undefined)
  const session = new AttemptSession(quiz, start, await readWaiting(start.attempt.id))
  setCurrent(session)
  // The quiz's own screen, under this one, offers to go on instead of to start.
  void queryClient.invalidateQueries({ queryKey: quizKey(quiz.cmid), exact: true })
  return session
}

/**
 * Continues the attempt that runs on Campus Virtual, after the app was closed; false when there is
 * none any more. Never starts one: that is the quiz's own screen's to ask.
 */
export async function resumeSession(cmid: number, password: string | null): Promise<boolean> {
  const quiz = await readQuiz(cmid)
  const running = quiz.attempts.find((a) => a.state === 'inProgress' || a.state === 'overdue')
  if (!running || quiz.attemptMode !== 'inApp') {
    // Over meanwhile, or taken on Campus Virtual.
    keepQuiz(quiz)
    notRunning(cmid)
    return false
  }
  const last = runningQuiz()
  const { page } = await startAttempt(cmid, password, false)
  if (sessionOf(cmid)) return true
  const session = await openSession(quiz, page)
  // Back to the page the student was on, where the quiz lets them.
  if (last?.attemptId === session.id && last.page !== page.page && !page.attempt.sequential)
    await session.goTo(last.page).catch(() => undefined)
  return true
}

/**
 * At the app's start: goes on with the attempt it was closed on when the phone still holds answers
 * for it, so they are sent without the student having to open it.
 */
export async function sendKept(running: RunningQuiz) {
  if (sessionOf(running.cmid) || Object.keys(await readWaiting(running.attemptId)).length === 0)
    return
  // It asks for the quiz's password, or there is no answer: its own screen goes on with it.
  await resumeSession(running.cmid, null).catch(() => undefined)
}

/** The quiz's attempt, while the app has it open. */
export const useSession = (cmid: number) =>
  useSyncExternalStore(
    (changed) => {
      watchers.add(changed)
      return () => void watchers.delete(changed)
    },
    () => (current?.cmid === cmid ? current : null),
  )
export const sessionOf = (cmid: number) => (current?.cmid === cmid ? current : null)

/** Over and read: the session goes. */
export const closeSession = (session: AttemptSession) => {
  if (current === session) setCurrent(null)
}
/** Sign-out. */
export const dropSession = () => setCurrent(null)
