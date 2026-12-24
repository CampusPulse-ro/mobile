/**
 * A quiz attempt on Campus Virtual behind our API, in memory: the rules of the API's
 * `CampusVirtualQuizAttempts.cs` that the app depends on (its end: CampusPulse-ro/api#146), in place
 * of `src/quiz/attempt/api.ts`. What each request did is in `log`. A test makes requests or their
 * answers get lost.
 */
import { onlineManager } from '@tanstack/react-query'

import { ApiError } from '../../src/api/http'
import { realNow } from '../clock'

type Kind = 'text' | 'essay' | 'gaps'
interface Stored {
  text: string
  /** Moodle's sequence check: moves with a submitted step, not with a save. */
  sequence: number
  savedAt: number | null
  /** When the student gave it: as this app said, else when it was saved. */
  givenAt: number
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
  /** It ends because the quiz closes, not by its time limit. */
  closes: boolean
}

const defaults: Settings = {
  sequential: false,
  overdue: 'autoSubmit',
  limit: null,
  grace: 60_000,
  pages: [[1], [2], [3]],
  takes: 50,
  closes: false,
}

export let cv: Settings & {
  state: 'inProgress' | 'overdue' | 'finished' | 'abandoned'
  current: number
  endsAt: number | null
  graceEndsAt: number | null
  /** When Moodle began the grace period (`timecheckstate`; its own clockwork corrects that later). */
  began: number | null
  questions: Record<number, Stored>
  started: number
  /** An essay's files that arrived when the attempt could only be handed in. */
  files: Record<number, string[]>
}
export let log: { call: Call; sent: unknown; got: string }[] = []
/** These answers take this long to come back, after the request was done. */
export let slowAnswers: Partial<Record<Call, number>> = {}
/** The next answers that get lost after the request was done, and the next requests that never arrive. */
export let loseAnswers: Partial<Record<Call, number>> = {}
export let loseRequests: Partial<Record<Call, number>> = {}
/** The next ones that are done, but whose page can't be read again; and that Campus Virtual never gets. */
export let unreadable: Partial<Record<Call, number>> = {}
export let unreached: Partial<Record<Call, number>> = {}
let slow: Partial<Record<Call, number>> = {}
let taken: number[] = []

export function openQuiz(settings: Partial<Settings> = {}) {
  const all = { ...defaults, ...settings }
  cv = {
    ...all,
    state: 'inProgress',
    current: 0,
    endsAt: all.limit === null ? null : realNow() + all.limit,
    graceEndsAt: null,
    began: null,
    questions: Object.fromEntries(
      all.pages.flat().map((slot) => [
        slot,
        {
          text: '',
          sequence: 1,
          savedAt: null,
          givenAt: 0,
          kind: 'text',
          closed: false,
          pictures: false,
          files: [],
        },
      ]),
    ),
    started: 1,
    files: {},
  }
  log = []
  slowAnswers = {}
  loseAnswers = {}
  loseRequests = {}
  unreadable = {}
  unreached = {}
  slow = {}
  taken = []
  silent = false
}
export const makeSlow = (call: Call, ms: number) => {
  slow[call] = ms
}
export const calls = (call: Call) => log.filter((entry) => entry.call === call)

/** As an API from before `leftOut`. */
let silent = false
export const saysNoLeftOut = () => {
  silent = true
}

const refused = (refusal: string, endsAt?: string | null) =>
  new ApiError(409, { type: 'campus-virtual-quiz-not-allowed', refusal, endsAt })
/** From here on an attempt can only be handed in (`QuizRules.EndingMargin`, `IsEnding`). */
const MARGIN = 8000
/**
 * Once a quiz has closed, and its grace period is over, Moodle hides its settings: the API can't say
 * its rules any more (measured: `mod/quiz/accessrule/openclosedate`, `prevent_access`).
 */
const isHidden = () =>
  cv.closes &&
  cv.endsAt !== null &&
  realNow() >= cv.endsAt + (cv.overdue === 'gracePeriod' ? cv.grace : 0)
/** When the attempt really ends, and when the API thinks so. */
const ends = () =>
  cv.state === 'inProgress' ? cv.endsAt : cv.state === 'overdue' ? cv.graceEndsAt : null
const deadline = () => (cv.state === 'overdue' && isHidden() ? cv.began : ends())
function isEnding() {
  const end = deadline()
  if (end === null) return false
  return realNow() >= end - MARGIN && realNow() < end + (cv.state === 'overdue' ? 60_000 : 300_000)
}
const handIn = (filesKept?: boolean) =>
  new ApiError(409, { type: 'campus-virtual-quiz-hand-in', endsAt: iso(deadline()), filesKept })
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
  endsAt: iso(cv.state === 'overdue' && isHidden() ? null : cv.endsAt),
  graceEndsAt: iso(cv.state === 'overdue' ? deadline() : null),
  timed: cv.limit !== null && !cv.closes,
  overdue: isHidden() ? null : cv.overdue,
  sequential: cv.sequential && !isHidden(),
  pageCount: cv.pages.length,
  currentPage: cv.current,
  serverTime: iso(realNow()),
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
              files: q.files.map((name) => ({ fileId: name, name })),
            },
          }
        : q.kind === 'gaps'
          ? {
              kind: 'gaps',
              readOnly: q.closed,
              gaps: [{ id: 'sub1', kind: 'text', options: [], values: q.text ? [q.text] : [] }],
            }
          : { kind: 'text', readOnly: q.closed, text: q.text, unit: null },
  }
}

/** What Moodle does on any read once the time has passed, and its own clockwork a minute later. */
export function expire() {
  if (cv.state === 'inProgress' && cv.endsAt !== null && realNow() >= cv.endsAt) {
    cv.state = { autoSubmit: 'finished', gracePeriod: 'overdue', autoAbandon: 'abandoned' }[
      cv.overdue
    ] as typeof cv.state
    if (cv.overdue === 'gracePeriod') {
      cv.graceEndsAt = cv.endsAt + cv.grace
      cv.began = realNow()
    }
  } else if (cv.state === 'overdue' && realNow() >= (cv.graceEndsAt ?? 0)) cv.state = 'abandoned'
}
function open() {
  if (isEnding()) throw handIn()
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
  for (const slot of cv.pages[at]) cv.questions[slot].savedAt ??= realNow()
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
  typedAt?: string
  text?: string | null
  parts?: Record<string, string[]>
}
/** Whether it was answered elsewhere after this answer was given (`Changed`, `GivenAt`). */
const isChanged = (a: Sent) => {
  const q = cv.questions[a.slot]
  if (a.typedAt) return q.text !== '' && q.givenAt > Math.min(Date.parse(a.typedAt), realNow())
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
    // Moodle drops the spaces around a text (measured: short answer, numerical, blanks); an essay
    // sent without one stays as it is.
    if (a.text !== null || q.kind !== 'essay')
      q.text = (q.kind === 'gaps' ? (a.parts?.sub1?.[0] ?? '') : (a.text ?? '')).trim()
    q.savedAt = realNow()
    q.givenAt = a.typedAt ? Date.parse(a.typedAt) : realNow()
    if (submitted) q.sequence++
  }
}
/** An answer saved with another device. */
export const elsewhere = (slot: number, text: string) =>
  store([{ slot, sequenceCheck: 0, text }], false)

const texts = (answers: Sent[]) =>
  Object.fromEntries(answers.map((a) => [a.slot, a.parts?.sub1?.[0] ?? a.text]))
async function call<T>(name: Call, sent: unknown, work: () => T): Promise<T> {
  const entry = { call: name, sent, got: 'lost on the way' }
  log.push(entry)
  await new Promise((resolve) => setTimeout(resolve, slow[name] ?? cv.takes))
  if (!onlineManager.isOnline() || (loseRequests[name] ?? 0) > 0) {
    loseRequests[name] = Math.max(0, (loseRequests[name] ?? 0) - 1)
    throw new TypeError('Network request failed')
  }
  if ((unreached[name] ?? 0) > 0) {
    unreached[name]!--
    entry.got = 'not written'
    throw new ApiError(502, { type: 'campus-virtual-unavailable' })
  }
  let answer: T
  try {
    answer = structuredClone(work())
  } catch (error) {
    entry.got =
      problemOf(error).refusal ?? problemOf(error).type?.replace(/^.*-quiz-/, '') ?? 'error'
    throw error
  }
  if ((loseAnswers[name] ?? 0) > 0) {
    loseAnswers[name]!--
    entry.got = 'done, answer lost'
    throw new TypeError('Network request failed')
  }
  if ((unreadable[name] ?? 0) > 0) {
    unreadable[name]!--
    entry.got = 'done, not read again'
    throw new ApiError(502, { type: 'campus-virtual-written' })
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
  attemptEnds: true,
  rules: isHidden()
    ? { graceSeconds: null, overdue: null }
    : { graceSeconds: cv.grace / 1000, overdue: cv.overdue },
  attempts: [
    { id: 6 + cmid, number: 1, state: cv.state, endsAt: iso(deadline()), handIn: isEnding() },
  ],
})
export const theQuiz = quiz as (cmid?: number) => never

export const startAttempt = (cmid: number, _password: string | null, confirm: boolean) =>
  call('start', { confirm }, () => {
    if (isEnding()) throw handIn()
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
      if (cv.state === 'overdue' && !isEnding()) return overduePage()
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
  change: { sequenceCheck: number; typedAt?: string; keep: string[]; files: { name: string }[] },
) =>
  call('attach', { slot, files: change.files.map((f) => f.name) }, () => {
    const names = [...change.keep, ...change.files.map((f) => f.name)]
    if (isEnding() && cv.state === 'inProgress') {
      cv.files[slot] = names
      throw handIn(true)
    }
    page(pageOf(slot))
    if (cv.questions[slot].sequence !== change.sequenceCheck) throw changed([slot])
    cv.questions[slot].files = names
    cv.questions[slot].savedAt = realNow()
    cv.questions[slot].givenAt = change.typedAt ? Date.parse(change.typedAt) : realNow()
    return update([slot])
  })
export const readSummary = () =>
  call('summary', null, () => {
    open()
    return {
      attempt: info(),
      questions: cv.pages.flat().map(model),
      notAnswered: 0,
      flagged: 0,
    }
  })
export const finishAttempt = (
  _cmid: number,
  _id: number,
  body: { confirm: boolean; timeUp: boolean; answers: Sent[]; filesKept?: number[] },
) =>
  call('finish', { ...(body.timeUp && { timeUp: true }), ...texts(body.answers) }, () => {
    const asked = [
      ...body.answers.map((a) => a.slot),
      ...Object.keys(cv.files).map(Number),
      ...(body.filesKept ?? []),
    ]
    const left = () => [...new Set(asked)].filter((slot) => !taken.includes(slot))
    const result = () => ({
      attemptId: 7,
      state: cv.state,
      quiz: quiz(),
      ...(!silent && { leftOut: left() }),
    })
    if (cv.state === 'finished' || cv.state === 'abandoned') return result()
    const end = deadline()
    if (!body.confirm && cv.state === 'overdue') return result()
    if (!body.confirm && (end === null || realNow() < end - 5000))
      throw refused('timeNotUp', iso(end))
    if (body.answers.length > 0 && cv.state === 'overdue') throw refused('overdue')
    // Too long after its end Moodle has ended it by itself, as the quiz says.
    if (end !== null && realNow() > ends()! + 60_000) {
      expire()
      return result()
    }
    let answers = body.answers
    if (body.timeUp || isEnding()) {
      // Straight to Moodle, without a read: it takes them for a minute after the end.
      answers = answers.filter(
        (a) => !isChanged(a) && !cv.questions[a.slot].closed && !cv.questions[a.slot].pictures,
      )
    } else if (answers.length > 0) accept(answers)
    store(answers, true)
    for (const [slot, names] of Object.entries(cv.files)) cv.questions[Number(slot)].files = names
    taken = [...answers.map((a) => a.slot), ...Object.keys(cv.files).map(Number)]
    // Of a closed quiz the API doesn't know that it has a grace period.
    if (!body.confirm && cv.overdue === 'gracePeriod' && !isHidden()) {
      cv.state = 'overdue'
      cv.graceEndsAt = (cv.endsAt ?? 0) + cv.grace
      cv.began = realNow()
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
    endsAt?: string
    filesKept?: boolean
  }
  return {
    type: body.type ?? null,
    refusal: body.refusal ?? null,
    slots: body.slots ?? (body.inputProblems ?? []).map((p) => p.slot),
    preventReasons: [],
    endsAt: body.endsAt ?? null,
    filesKept: body.filesKept === true,
  }
}
