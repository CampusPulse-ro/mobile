/**
 * A quiz attempt on Campus Virtual behind our API, in memory: the rules of the API's
 * `CampusVirtualQuizAttempts.cs` that the app depends on, in place of `src/quiz/attempt/api.ts`.
 * What each request did is in `log`. A test makes requests or their answers get lost.
 */
import { onlineManager } from '@tanstack/react-query'

import { ApiError } from '../../src/api/http'

type Kind = 'text' | 'essay'
interface Stored {
  text: string
  /** Moodle's sequence check: moves with a submitted step, not with a save. */
  sequence: number
  savedAt: number | null
  kind: Kind
  closed: boolean
  /** An essay with pictures: its text can't be saved from here. */
  pictures: boolean
  files: string[]
}
type Call =
  'start' | 'read' | 'save' | 'move' | 'check' | 'flag' | 'attach' | 'summary' | 'finish' | 'quiz'
interface Settings {
  sequential: boolean
  overdue: 'autoSubmit' | 'gracePeriod' | 'autoAbandon'
  /** How long the attempt has, and its grace period (ms; null: no limit). */
  limit: number | null
  grace: number
  pages: number[][]
  /** How long a request takes. */
  takes: number
}

const defaults: Settings = {
  sequential: false,
  overdue: 'autoSubmit',
  limit: null,
  grace: 60_000,
  pages: [[1], [2], [3]],
  takes: 50,
}

export let cv: Settings & {
  state: 'inProgress' | 'overdue' | 'finished' | 'abandoned'
  current: number
  endsAt: number | null
  graceEndsAt: number | null
  questions: Record<number, Stored>
  started: number
}
export let log: { call: Call; sent: unknown; got: string }[] = []
/** These answers take this long to come back, after the request was done. */
export let slowAnswers: Partial<Record<Call, number>> = {}
/** The next answers that get lost after the request was done, and the next requests that never arrive. */
export let loseAnswers: Partial<Record<Call, number>> = {}
export let loseRequests: Partial<Record<Call, number>> = {}
let slow: Partial<Record<Call, number>> = {}
let taken: number[] = []

export function openQuiz(settings: Partial<Settings> = {}) {
  const all = { ...defaults, ...settings }
  cv = {
    ...all,
    state: 'inProgress',
    current: 0,
    endsAt: all.limit === null ? null : Date.now() + all.limit,
    graceEndsAt: null,
    questions: Object.fromEntries(
      all.pages.flat().map((slot) => [
        slot,
        {
          text: '',
          sequence: 1,
          savedAt: null,
          kind: 'text',
          closed: false,
          pictures: false,
          files: [],
        },
      ]),
    ),
    started: 1,
  }
  log = []
  slowAnswers = {}
  loseAnswers = {}
  loseRequests = {}
  slow = {}
  taken = []
}
export const makeSlow = (call: Call, ms: number) => {
  slow[call] = ms
}
export const calls = (call: Call) => log.filter((entry) => entry.call === call)

const refused = (refusal: string) =>
  new ApiError(409, { type: 'campus-virtual-quiz-not-allowed', refusal })
const changed = (slots: number[]) =>
  new ApiError(409, { type: 'campus-virtual-quiz-changed', slots })
const invalid = (slots: number[]) =>
  new ApiError(400, {
    type: 'campus-virtual-invalid-input',
    inputProblems: slots.map((slot) => ({ kind: 'answer', slot })),
  })

const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString())
/** The attempt of quiz 1 is 7, of quiz 2 is 8: the same questions, for what two sessions share. */
const info = (id = 7) => ({
  id,
  quizId: 1,
  number: 1,
  state: cv.state,
  startedAt: null,
  endsAt: iso(cv.endsAt),
  graceEndsAt: iso(cv.graceEndsAt),
  timed: cv.limit !== null,
  overdue: cv.overdue,
  sequential: cv.sequential,
  pageCount: cv.pages.length,
  currentPage: cv.current,
  serverTime: iso(Date.now()),
})
const pageOf = (slot: number) => cv.pages.findIndex((page) => page.includes(slot))
const model = (slot: number) => {
  const q = cv.questions[slot]
  return {
    slot,
    number: String(slot),
    type: q.kind === 'essay' ? 'essay' : 'shortanswer',
    page: pageOf(slot),
    state: q.closed ? 'correct' : q.text ? 'answered' : 'notAnswered',
    flagged: false,
    sequenceCheck: q.sequence,
    savedAt: iso(q.savedAt),
    blockedByPrevious: false,
    html: '',
    input:
      q.kind === 'essay'
        ? {
            kind: 'essay',
            readOnly: q.closed,
            essay: {
              format: 'plain',
              text: q.text,
              textHasEmbeddedFiles: q.pictures,
              files: q.files.map((fileId) => ({ fileId, name: fileId })),
            },
          }
        : { kind: 'text', readOnly: q.closed, text: q.text, unit: null },
  }
}

/** What Moodle does on any read once the time has passed, and its own clockwork a minute later. */
export function expire() {
  if (cv.state === 'inProgress' && cv.endsAt !== null && Date.now() >= cv.endsAt) {
    cv.state = { autoSubmit: 'finished', gracePeriod: 'overdue', autoAbandon: 'abandoned' }[
      cv.overdue
    ] as typeof cv.state
    if (cv.overdue === 'gracePeriod') cv.graceEndsAt = cv.endsAt + cv.grace
  } else if (cv.state === 'overdue' && Date.now() >= (cv.graceEndsAt ?? 0)) cv.state = 'abandoned'
}
function open() {
  expire()
  if (cv.state === 'overdue') throw refused('overdue')
  if (cv.state !== 'inProgress') throw refused('notInProgress')
}
const overduePage = () => ({ attempt: info(), page: cv.current, nextPage: null, questions: [] })
function page(at: number) {
  open()
  if (cv.sequential && at !== cv.current) throw refused('notThisPage')
  // Moodle gives a question its first time when its page is first shown.
  const questions = cv.pages[at].map(model)
  for (const slot of cv.pages[at]) cv.questions[slot].savedAt ??= Date.now()
  return {
    attempt: info(),
    page: at,
    nextPage: at + 1 < cv.pages.length ? at + 1 : null,
    questions,
  }
}

interface Sent {
  slot: number
  sequenceCheck: number
  savedAt?: string | null
  text?: string
}
const isChanged = (a: Sent) => {
  const q = cv.questions[a.slot]
  return (
    q.sequence !== a.sequenceCheck ||
    (a.savedAt ? (q.savedAt ?? 0) > Date.parse(a.savedAt) : q.text !== '' && q.savedAt !== null)
  )
}
function accept(answers: Sent[]) {
  for (const a of answers) page(pageOf(a.slot))
  const newer = answers.filter(isChanged)
  if (newer.length > 0) throw changed(newer.map((a) => a.slot))
  if (answers.some((a) => cv.questions[a.slot].closed)) throw refused('questionClosed')
  const bad = answers.filter((a) => cv.questions[a.slot].pictures)
  if (bad.length > 0) throw invalid(bad.map((a) => a.slot))
}
function store(answers: Sent[], submitted: boolean) {
  for (const a of answers) {
    const q = cv.questions[a.slot]
    q.text = a.text ?? ''
    q.savedAt = Date.now()
    if (submitted) q.sequence++
  }
}
/** An answer saved with another device. */
export const elsewhere = (slot: number, text: string) =>
  store([{ slot, sequenceCheck: 0, text }], false)

const texts = (answers: Sent[]) => Object.fromEntries(answers.map((a) => [a.slot, a.text]))
async function call<T>(name: Call, sent: unknown, work: () => T): Promise<T> {
  const entry = { call: name, sent, got: 'lost on the way' }
  log.push(entry)
  await new Promise((resolve) => setTimeout(resolve, slow[name] ?? cv.takes))
  if (!onlineManager.isOnline() || (loseRequests[name] ?? 0) > 0) {
    loseRequests[name] = Math.max(0, (loseRequests[name] ?? 0) - 1)
    throw new TypeError('Network request failed')
  }
  let answer: T
  try {
    answer = structuredClone(work())
  } catch (error) {
    entry.got = problemOf(error).refusal ?? problemOf(error).type ?? 'error'
    throw error
  }
  if ((loseAnswers[name] ?? 0) > 0) {
    loseAnswers[name]!--
    entry.got = 'done, answer lost'
    throw new TypeError('Network request failed')
  }
  entry.got = 'ok'
  if (slowAnswers[name]) await new Promise((resolve) => setTimeout(resolve, slowAnswers[name]))
  return answer
}

const quiz = (cmid = 1) => ({
  cmid,
  courseId: 1,
  name: 'Lab test',
  attemptMode: 'inApp',
  rules: { graceSeconds: cv.grace / 1000 },
  attempts: [{ id: 6 + cmid, state: cv.state }],
})
export const theQuiz = quiz as (cmid?: number) => never

export const startAttempt = (cmid: number, _password: string | null, confirm: boolean) =>
  call('start', { confirm }, () => {
    expire()
    if (cv.state === 'overdue') return { new: false, page: overduePage() }
    if (cv.state !== 'inProgress') {
      if (!confirm) throw invalid([])
      cv.started++
    }
    const started = page(cv.current)
    return { new: false, page: { ...started, attempt: info(6 + cmid) } }
  })
export const readPage = (_cmid: number, _id: number, at: number | null) =>
  call('read', at, () => {
    try {
      return page(at ?? cv.current)
    } catch (error) {
      if (cv.state === 'overdue') return overduePage()
      throw error
    }
  })
const update = (slots: number[]) => ({
  attempt: info(),
  questions: [...new Set(slots.map(pageOf))].flatMap((at) => cv.pages[at].map(model)),
})
export const saveAnswers = (_cmid: number, id: number, answers: Sent[]) =>
  call('save', texts(answers), () => {
    accept(answers)
    store(answers, false)
    return { ...update(answers.map((a) => a.slot)), attempt: info(id) }
  })
export const moveForward = (_cmid: number, _id: number, to: number, answers: Sent[]) =>
  call('move', { to, ...texts(answers) }, () => {
    open()
    if (to !== cv.current + 1) throw refused('notThisPage')
    accept(answers)
    store(answers, true)
    cv.current = to
    return page(to)
  })
export const checkQuestion = (_cmid: number, _id: number, answer: Sent) =>
  call('check', texts([answer]), () => {
    accept([answer])
    store([answer], true)
    cv.questions[answer.slot].closed = true
    return update([answer.slot])
  })
export const tryAgain = async () => {
  throw new Error('not in these tests')
}
export const flagQuestion = (_cmid: number, _id: number, slot: number, flagged: boolean) =>
  call('flag', { slot, flagged }, () => {
    page(pageOf(slot))
    return update([slot])
  })
export const saveAttachments = (
  _cmid: number,
  _id: number,
  slot: number,
  change: { sequenceCheck: number; keep: string[]; files: { name: string }[] },
) =>
  call('attach', { slot, files: change.files.map((f) => f.name) }, () => {
    page(pageOf(slot))
    if (cv.questions[slot].sequence !== change.sequenceCheck) throw changed([slot])
    cv.questions[slot].files = [...change.keep, ...change.files.map((f) => f.name)]
    cv.questions[slot].savedAt = Date.now()
    return update([slot])
  })
export const readSummary = () =>
  call('summary', null, () => {
    open()
    return {
      attempt: info(),
      questions: cv.pages.flat().map((slot) => ({ slot, page: pageOf(slot) })),
      notAnswered: 0,
      flagged: 0,
    }
  })
export const finishAttempt = (
  _cmid: number,
  _id: number,
  body: { confirm: boolean; timeUp: boolean; answers: Sent[] },
) =>
  call('finish', { ...(body.timeUp && { timeUp: true }), ...texts(body.answers) }, () => {
    const left = () => body.answers.map((a) => a.slot).filter((slot) => !taken.includes(slot))
    const result = () => ({ attemptId: 7, state: cv.state, quiz: quiz(), leftOut: left() })
    if (cv.state === 'finished' || cv.state === 'abandoned') return result()
    const end = cv.state === 'overdue' ? cv.graceEndsAt : cv.endsAt
    if (!body.confirm && (end === null || Date.now() < end - 5000)) throw refused('timeNotUp')
    if (body.answers.length > 0 && cv.state === 'overdue') throw refused('overdue')
    let answers = body.answers
    if (body.timeUp) {
      // Straight to Moodle, without a read: it takes them for a minute after the end.
      answers = answers.filter(
        (a) => !isChanged(a) && !cv.questions[a.slot].closed && !cv.questions[a.slot].pictures,
      )
      if (end !== null && Date.now() > end + 60_000) answers = []
    } else if (answers.length > 0) accept(answers)
    store(answers, true)
    taken = answers.map((a) => a.slot)
    if (!body.confirm && cv.overdue === 'gracePeriod') {
      cv.state = 'overdue'
      cv.graceEndsAt = (cv.endsAt ?? 0) + cv.grace
    } else cv.state = 'finished'
    return result()
  })
export const readQuiz = (cmid: number) => call('quiz', null, () => quiz(cmid))
export const keepQuiz = () => undefined

export function problemOf(error: unknown) {
  const body = (error instanceof ApiError ? (error.body ?? {}) : {}) as {
    type?: string
    refusal?: string
    slots?: number[]
    inputProblems?: { slot?: number }[]
  }
  return {
    type: body.type ?? null,
    refusal: body.refusal ?? null,
    slots: body.slots ?? (body.inputProblems ?? []).map((p) => p.slot),
    preventReasons: [],
  }
}
