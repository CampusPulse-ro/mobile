/**
 * What can cost a student an answer, a page or a whole attempt (`src/quiz/attempt/session.ts`),
 * against the API's rules in memory (`server.ts`).
 */
import { onlineManager } from '@tanstack/react-query'
import { beforeEach, describe, expect, test } from 'bun:test'

import {
  forgetKept,
  recallRunning,
  runningQuizzes,
  type UnsavedAnswers,
} from '../../src/quiz/attempt/kept'
import {
  dropSessions,
  openSession,
  resumeSession,
  sendKept,
  sessionOf,
  type AttemptSession,
} from '../../src/quiz/attempt/session'
import { pass, resetTime, settle } from '../clock'
import { appState, storage } from '../setup'
import * as server from './server'
import {
  calls,
  cv,
  elsewhere,
  loseAnswers,
  loseRequests,
  makeSlow,
  openQuiz,
  slowAnswers,
} from './server'

const MINUTE = 60_000
/** A request takes 50 ms here; long enough for a few of them. */
const MOMENT = 700

async function open(settings: Parameters<typeof openQuiz>[0] = {}): Promise<AttemptSession> {
  openQuiz(settings)
  return start()
}
async function start(cmid = 1) {
  const started = server.startAttempt(cmid, null, true)
  await pass(cv.takes)
  const session = await openSession(server.theQuiz(cmid), (await started).page as never)
  await pass(MOMENT)
  return session
}
const type = (session: AttemptSession, slot: number, text: string) =>
  session.setDraft(slot, { text })
/** Lets the time pass until the attempt has only this much left. */
const untilLeft = (ms: number) => pass(cv.endsAt! - Date.now() - ms)
const shown = (session: AttemptSession, slot: number) => session.state.drafts.get(slot)?.text
const online = async (on: boolean) => {
  onlineManager.setOnline(on)
  await settle()
}
/** Android ends the app; `sendKept` runs at its next start. */
async function restart() {
  await pass(1000)
  dropSessions()
  const kept = new Map(storage)
  await forgetKept()
  for (const [key, value] of kept) storage.set(key, value)
  await recallRunning()
  const stop = sendKept()
  await pass(MOMENT)
  return stop
}
const unsaved = () => {
  const saved = storage.get('campuspulse.quiz.unsaved.1')
  return saved ? (JSON.parse(saved) as UnsavedAnswers).answers : []
}
const goTo = async (session: AttemptSession, page: number) => {
  void session.goTo(page)
  await pass(MOMENT)
}
async function submit(session: AttemptSession) {
  session.askFinish()
  await pass(1000)
  const result = session.finish()
  await pass(10_000)
  return result
}

beforeEach(async () => {
  onlineManager.setOnline(true)
  dropSessions()
  await forgetKept()
  storage.clear()
  resetTime()
})

describe('saving', () => {
  test('an answer is saved 3 s after it was changed', async () => {
    const session = await open()
    type(session, 1, 'frog')
    expect(session.state.waiting.size).toBe(1)
    await pass(3000 + MOMENT)
    expect(cv.questions[1].text).toBe('frog')
    expect(session.state.waiting.size).toBe(0)
  })

  test('an answer without a connection stays on the phone and goes when it is back', async () => {
    const session = await open()
    await online(false)
    type(session, 1, 'frog')
    await pass(5000)
    expect(session.state.save.kind).toBe('offline')
    await online(true)
    await pass(MOMENT)
    expect(cv.questions[1].text).toBe('frog')
  })

  test('answers on several pages go after a restart, without opening the attempt', async () => {
    const session = await open()
    await goTo(session, 1)
    await online(false)
    type(session, 2, 'two')
    await goTo(session, 0)
    type(session, 1, 'one')
    const stop = await restart()
    expect(sessionOf(1)).toBeNull()
    await online(true)
    await pass(MOMENT)
    expect([cv.questions[1].text, cv.questions[2].text]).toEqual(['one', 'two'])
    stop()
  })

  test('one answer that is not taken holds up no other, nor handing in', async () => {
    const session = await open({ pages: [[1, 2, 3]] })
    cv.questions[2].pictures = true
    type(session, 1, 'one')
    type(session, 2, 'edited')
    type(session, 3, 'three')
    await pass(3000 + MOMENT)
    expect([cv.questions[1].text, cv.questions[3].text]).toEqual(['one', 'three'])
    expect([...session.state.refused]).toEqual([2])
    // Not sent again until the student changes it.
    const before = calls('save').length
    await pass(2 * MINUTE)
    expect(calls('save').length).toBe(before)

    expect(await submit(session)).toBe('done')
    expect(cv.state).toBe('finished')
    expect(session.state.unsaved.map((one) => [one.number, one.text])).toEqual([['2', 'edited']])
  })

  test('a refusal that names no answer is found out one by one', async () => {
    const session = await open({ pages: [[1, 2]] })
    type(session, 1, 'one')
    type(session, 2, 'two')
    cv.questions[1].closed = true
    await pass(3000 + MOMENT)
    expect(cv.questions[2].text).toBe('two')
    // It can't be answered any more: shown as it is, the student's own kept to read.
    expect(shown(session, 1)).toBe('')
    expect(unsaved().map((one) => one.text)).toEqual(['one'])
  })
})

describe('an answer that was changed elsewhere', () => {
  test('is not overwritten by an older one kept on the phone', async () => {
    const session = await open()
    type(session, 1, 'first')
    await pass(3000 + MOMENT)
    await online(false)
    type(session, 1, 'older, on the phone')
    await pass(5000)
    elsewhere(1, 'newer, on the laptop')
    dropSessions()
    await online(true)
    const stop = await restart()
    expect(cv.questions[1].text).toBe('newer, on the laptop')
    const again = sessionOf(1)!
    expect(shown(again, 1)).toBe('newer, on the laptop')
    expect(again.state.changedElsewhere).toBe(true)

    // The student's own is theirs to use, also after another restart.
    stop()
    const stopAgain = await restart()
    await resumeAndPass()
    const last = sessionOf(1)!
    expect(last.state.aside.get(1)?.text).toBe('older, on the phone')
    last.useAside(1)
    await pass(3000 + MOMENT)
    expect(cv.questions[1].text).toBe('older, on the phone')
    stopAgain()
  })

  test('is not overwritten after a failed save, on the next read', async () => {
    const session = await open()
    loseRequests.save = 1
    type(session, 1, 'mine')
    await pass(3000 + MOMENT)
    expect(session.state.save.kind).toBe('failed')
    elsewhere(1, 'theirs')
    void session.refresh()
    await pass(MOMENT)
    expect(cv.questions[1].text).toBe('theirs')
    expect(shown(session, 1)).toBe('theirs')
    expect(session.state.aside.get(1)?.text).toBe('mine')
  })

  test('is not overwritten on a page that is read only later', async () => {
    const session = await open()
    await goTo(session, 1)
    await online(false)
    type(session, 2, 'mine')
    await pass(1000)
    elsewhere(2, 'theirs')
    dropSessions()
    await online(true)
    const stop = await restart()
    expect(cv.questions[2].text).toBe('theirs')
    stop()
  })

  test('is not overwritten by one from an older version, which has no base', async () => {
    openQuiz()
    elsewhere(1, 'theirs')
    storage.set('campuspulse.quiz.waiting.7', JSON.stringify({ 1: { draft: { text: 'mine' } } }))
    const session = await start()
    expect(shown(session, 1)).toBe('theirs')
    expect(cv.questions[1].text).toBe('theirs')
  })

  test('there and back again is newer all the same', async () => {
    const session = await open()
    type(session, 1, 'true')
    await pass(3000 + MOMENT)
    await online(false)
    type(session, 1, 'false')
    await pass(5000)
    elsewhere(1, 'false')
    await pass(1000)
    elsewhere(1, 'true')
    await online(true)
    await pass(MOMENT)
    expect(cv.questions[1].text).toBe('true')
  })

  test('is not what a first read of the page is', async () => {
    // Moodle gives an untouched question a time when its page is first shown.
    const session = await open()
    expect(session.state.questions.get(1)?.savedAt).toBeNull()
    loseRequests.save = 1
    type(session, 1, 'mine')
    await pass(3000 + MOMENT)
    void session.refresh()
    await pass(MOMENT)
    expect(cv.questions[1].text).toBe('mine')
    expect(session.state.changedElsewhere).toBe(false)
  })

  test('is not our own save whose answer got lost, also after a restart', async () => {
    const session = await open()
    loseAnswers.save = 1
    type(session, 1, 'frog')
    await pass(3000 + MOMENT)
    type(session, 1, 'frogs')
    const stop = await restart()
    expect(cv.questions[1].text).toBe('frogs')
    expect(sessionOf(1)!.state.changedElsewhere).toBe(false)
    stop()
  })

  test('is not checked instead of the one the student sees', async () => {
    const session = await open()
    loseRequests.save = 1
    type(session, 1, 'mine')
    await pass(3000 + MOMENT)
    elsewhere(1, 'theirs')
    void session.check(1)
    await pass(MOMENT)
    expect(calls('check').length).toBe(0)
    expect(shown(session, 1)).toBe('theirs')
  })

  test('is noticed after a flag too', async () => {
    const session = await open()
    loseRequests.save = 1
    type(session, 1, 'mine')
    await pass(3000 + MOMENT)
    elsewhere(1, 'theirs')
    void session.flag(1, true)
    await pass(3000 + MOMENT)
    expect(cv.questions[1].text).toBe('theirs')
    expect(session.state.changedElsewhere).toBe(true)
  })

  test('stops handing in, so the student sees it first', async () => {
    const session = await open()
    loseRequests.save = 9
    type(session, 1, 'mine')
    await pass(3000 + MOMENT)
    loseRequests.save = 0
    elsewhere(1, 'theirs')
    expect(await submit(session)).toBe('changed')
    expect(cv.state).toBe('inProgress')
    expect(await submit(session)).toBe('done')
  })
})

describe("an essay's files", () => {
  test('what is typed while they upload stays, and is saved after', async () => {
    const session = await open()
    cv.questions[1].kind = 'essay'
    void session.refresh()
    await pass(MOMENT)
    type(session, 1, 'First.')
    await pass(3000 + MOMENT)
    makeSlow('attach', 20_000)
    void session.attach(1, [], [{ name: 'photo.jpg' } as never])
    await pass(1000)
    type(session, 1, 'First. Second, typed meanwhile.')
    const before = calls('save').length
    await pass(15_000)
    expect(calls('save').length).toBe(before)
    await pass(10_000)
    expect(cv.questions[1].files).toEqual(['photo.jpg'])
    expect(shown(session, 1)).toBe('First. Second, typed meanwhile.')
    expect(cv.questions[1].text).toBe('First. Second, typed meanwhile.')
  })

  test('they hold up no other answer', async () => {
    const session = await open({ pages: [[1, 2]] })
    makeSlow('attach', 2 * MINUTE)
    void session.attach(1, [], [{ name: 'photo.jpg' } as never])
    await pass(1000)
    type(session, 2, 'two')
    await pass(3000 + MOMENT)
    expect(cv.questions[2].text).toBe('two')
    // Nor is it handed in without them.
    expect(await submit(session)).toBeNull()
  })
})

describe('a sequential quiz', () => {
  const next = async (session: AttemptSession, ms = MOMENT) => {
    await pass(1000)
    const moved = session.moveOn(session.state.page).catch(() => 'failed' as const)
    await pass(ms)
    return moved
  }

  test('pressed twice, it moves one page', async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'one')
    await pass(1000)
    const pressed = Promise.all([session.moveOn(0), session.moveOn(0)])
    await pass(MOMENT)
    expect(await pressed).toEqual([true, false])
    expect(cv.current).toBe(1)
    // Again before the student can have seen the new page.
    const session2 = session.moveOn(1)
    await pass(MOMENT)
    expect(cv.current).toBe(2)
    expect(await session2).toBe(true)
  })

  test('pressed again as the next page comes up, it stays there', async () => {
    const session = await open({ sequential: true })
    await pass(1000)
    void session.moveOn(0)
    await pass(100)
    expect(session.state.page).toBe(1)
    expect(await session.moveOn(1)).toBe(false)
    expect(cv.current).toBe(1)
  })

  test('goes on when Next arrived but its answer and the next read got lost', async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'one')
    loseAnswers.move = 1
    loseRequests.read = 1
    expect(await next(session)).toBe('failed')
    expect(cv.current).toBe(1)
    expect(await next(session)).toBe(true)
    expect(session.state.page).toBe(1)
    expect(cv.questions[1].text).toBe('one')
    expect(session.state.unsaved).toEqual([])
  })

  test('goes on when its answers went but the page did not turn', async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'one')
    await pass(3000 + MOMENT)
    cv.questions[1].sequence++
    expect(await next(session)).toBe(true)
    expect(cv.current).toBe(1)
  })

  test('comes back to the page it is on, after it moved elsewhere', async () => {
    const session = await open({ sequential: true })
    cv.current = 1
    void session.refresh()
    await pass(MOMENT)
    expect(session.state.page).toBe(1)
  })

  test('an answer of a closed page is kept to read, and blocks nothing', async () => {
    const session = await open({ sequential: true })
    await online(false)
    type(session, 1, 'too late')
    await pass(1000)
    cv.current = 1
    dropSessions()
    await online(true)
    const stop = await restart()
    const again = sessionOf(1)!
    expect(again.state.save.kind).toBe('saved')
    expect(unsaved().map((one) => [one.number, one.text])).toEqual([['1', 'too late']])
    stop()
  })
})

describe('handing in', () => {
  test('needs the last question on screen for a moment: a double tap is no answer', async () => {
    const session = await open()
    expect(await session.finish()).toBeNull()
    session.askFinish()
    await pass(200)
    expect(await session.finish()).toBeNull()
    expect(calls('finish').length).toBe(0)
  })

  test('pressed twice, it goes once', async () => {
    const session = await open()
    session.askFinish()
    await pass(1000)
    const pressed = Promise.all([session.finish(), session.finish()])
    await pass(MOMENT)
    expect(await pressed).toEqual(['done', null])
    expect(calls('finish').length).toBe(1)
  })

  test('its answer lost, it asks again and says what is true', async () => {
    const session = await open()
    type(session, 1, 'frog')
    loseRequests.save = 9
    loseAnswers.finish = 1
    expect(await submit(session)).toBe('done')
    expect(cv.questions[1].text).toBe('frog')
    expect(session.state.unsaved).toEqual([])
  })

  test('nothing arrived: it is not handed in, and can be again', async () => {
    const session = await open()
    loseRequests.finish = 2
    session.askFinish()
    await pass(1000)
    const failed = session.finish().catch(() => 'failed')
    await pass(5000)
    expect(await failed).toBe('failed')
    expect(cv.state).toBe('inProgress')
    expect(await submit(session)).toBe('done')
  })
})

describe('when the time runs out', () => {
  const rules = ['autoSubmit', 'gracePeriod', 'autoAbandon'] as const

  for (const overdue of rules)
    test(`${overdue}: what is typed until the last second is in`, async () => {
      const session = await open({ overdue, limit: MINUTE })
      type(session, 1, 'a')
      // A letter every half second, until the clock is at zero.
      for (let text = 'a'; session.state.timeUp === null; text += 'b') {
        type(session, 1, text)
        await pass(500)
      }
      await pass(3000)
      const typed = shown(session, 1)!
      expect(typed.length).toBeGreaterThan(100)
      expect(cv.questions[1].text).toBe(typed)
      expect(cv.state).toBe(overdue === 'gracePeriod' ? 'overdue' : 'finished')
      expect(session.state.timeUp).toBe(overdue === 'gracePeriod' ? 'grace' : 'auto')
      expect(session.state.unsaved).toEqual([])
    })

  // Any read once the time has passed ends the attempt first: here it wouldn't even count.
  test('no save starts so late that it would still run at the end', async () => {
    const session = await open({ overdue: 'autoAbandon', limit: MINUTE, takes: 800 })
    await untilLeft(3400)
    type(session, 1, 'late')
    await pass(10_000)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('late')
  })

  test('nor the one of every minute', async () => {
    // The session opens at 50 ms, so its minute is over 200 ms before the end.
    const session = await open({ overdue: 'autoAbandon', limit: MINUTE + 250 })
    await untilLeft(5000)
    type(session, 1, 'late')
    makeSlow('save', 800)
    await pass(10_000)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('late')
  })

  test('while it is being handed in, nothing else goes to Campus Virtual', async () => {
    const session = await open({ overdue: 'autoAbandon', limit: MINUTE })
    await pass(55_000)
    type(session, 1, 'late')
    await pass(4000)
    loseRequests.finish = 2
    await pass(1000)
    const before = server.log.length
    appState('background')
    appState('active')
    void session.goTo(1)
    void session.goTo(0)
    void session.refresh()
    void session.check(1)
    void session.flag(1, true)
    await pass(20_000)
    expect(new Set(server.log.slice(before).map((entry) => entry.call))).toEqual(
      new Set(['finish']),
    )
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('late')
  })

  test('submitted by the student in the last second: it counts, with the last answer', async () => {
    const session = await open({ overdue: 'autoAbandon', limit: MINUTE, takes: 800 })
    await untilLeft(3000)
    type(session, 1, 'late')
    session.askFinish()
    await untilLeft(500)
    const pressed = session.finish()
    await pass(10_000)
    expect(await pressed).toBe('done')
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('late')
  })

  test('an answer to an earlier read does not bring an ended attempt back', async () => {
    const session = await open({ limit: MINUTE })
    await untilLeft(3000)
    slowAnswers.read = 10_000
    const opened = session.goTo(1).catch(() => undefined)
    await pass(30_000)
    await opened
    expect(session.state.attempt.state).toBe('finished')
    expect(session.state.ended?.state).toBe('finished')
    expect(runningQuizzes()).toEqual([])
  })

  test('a gateway error does not end the handing in', async () => {
    const session = await open({ limit: MINUTE })
    await pass(55_000)
    type(session, 1, 'late')
    loseRequests.finish = 3
    await pass(30_000)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('late')
    expect(session.state.timeUp).toBe('auto')
  })

  test('a lost answer: it says how it ended, and that the answers are in', async () => {
    const session = await open({ limit: MINUTE })
    await pass(55_000)
    type(session, 1, 'late')
    loseAnswers.finish = 1
    await pass(20_000)
    expect(session.state.ended?.state).toBe('finished')
    expect(session.state.unsaved).toEqual([])
  })

  test('a save that is still on its way does not stop it', async () => {
    const session = await open({ limit: MINUTE })
    type(session, 1, 'a')
    makeSlow('save', 30_000)
    await pass(45_000)
    type(session, 1, 'ab')
    await pass(2 * MINUTE)
    expect(cv.state).toBe('finished')
    expect(session.state.ended?.state).toBe('finished')
  })

  test('changed again while a save has no answer yet: the last one is in', async () => {
    const session = await open({ limit: MINUTE })
    await untilLeft(15_000)
    slowAnswers.save = 40_000
    type(session, 1, 'a')
    await untilLeft(5000)
    expect(cv.questions[1].text).toBe('a')
    type(session, 1, 'ab')
    await pass(20_000)
    expect(cv.questions[1].text).toBe('ab')
    expect(session.state.unsaved).toEqual([])
  })

  test('an answer that is not taken: it ends without it, and says so', async () => {
    const session = await open({ limit: MINUTE, pages: [[1, 2]] })
    await pass(50_500)
    cv.questions[1].pictures = true
    type(session, 1, 'edited')
    type(session, 2, 'two')
    await pass(15_000)
    expect(cv.state).toBe('finished')
    expect(cv.questions[2].text).toBe('two')
    expect(unsaved().map((one) => one.number)).toEqual(['1'])
  })

  test('offline: it says so, then hands in, and names the answers that did not make it', async () => {
    const session = await open({ limit: MINUTE })
    await online(false)
    type(session, 1, 'ten minutes of work')
    await pass(MINUTE)
    expect(session.state.timeUp).toBe('offline')
    await pass(10 * MINUTE)
    server.expire()
    await online(true)
    await pass(5000)
    expect(session.state.ended?.state).toBe('finished')
    expect(session.state.unsaved.map((one) => one.text)).toEqual(['ten minutes of work'])
    expect(unsaved().map((one) => one.text)).toEqual(['ten minutes of work'])
  })

  test('offline, but back within the minute: they are in', async () => {
    const session = await open({ limit: MINUTE, overdue: 'autoAbandon' })
    await online(false)
    type(session, 1, 'work')
    await pass(MINUTE + 20_000)
    await online(true)
    await pass(5000)
    expect(cv.questions[1].text).toBe('work')
    expect(session.state.ended?.state).toBe('finished')
    expect(session.state.unsaved).toEqual([])
  })

  test('the app was closed: the answers kept go before anything reads the attempt', async () => {
    const session = await open({ limit: MINUTE, overdue: 'autoAbandon' })
    await online(false)
    type(session, 1, 'work')
    await pass(MINUTE)
    dropSessions()
    await online(true)
    const stop = await restart()
    expect(cv.questions[1].text).toBe('work')
    expect(cv.state).toBe('finished')
    expect(runningQuizzes()).toEqual([])
    stop()
  })

  test('the teacher gave more time: the student goes on', async () => {
    const session = await open({ limit: MINUTE })
    await pass(30_000)
    cv.endsAt = cv.endsAt! + 10 * MINUTE
    await pass(40_000)
    expect(session.state.timeUp).toBeNull()
    type(session, 1, 'more time')
    await pass(3000 + MOMENT)
    expect(cv.questions[1].text).toBe('more time')
    await pass(10 * MINUTE)
    expect(cv.state).toBe('finished')
  })
})

describe('in a grace period', () => {
  test('an unsent answer does not stop handing in', async () => {
    const session = await open({ limit: MINUTE, overdue: 'gracePeriod', grace: 15 * MINUTE })
    await online(false)
    type(session, 1, 'offline')
    await pass(2 * MINUTE)
    server.expire()
    await online(true)
    await pass(5000)
    expect(session.state.timeUp).toBe('grace')
    expect(session.state.unsaved.map((one) => one.text)).toEqual(['offline'])
    expect(await submit(session)).toBe('done')
    expect(cv.state).toBe('finished')
  })

  test('opened again after a restart, it still says it', async () => {
    await open({ limit: MINUTE, overdue: 'gracePeriod', grace: 15 * MINUTE })
    await pass(MINUTE + 5000)
    dropSessions()
    await resumeAndPass()
    const session = sessionOf(1)!
    expect(session.state.timeUp).toBe('grace')
    expect(await submit(session)).toBe('done')
  })

  test('confirmed as it began: handed in without the answers', async () => {
    const session = await open({ limit: MINUTE, overdue: 'gracePeriod' })
    cv.state = 'overdue'
    cv.graceEndsAt = cv.endsAt! + cv.grace
    type(session, 1, 'late')
    loseRequests.save = 1
    expect(await submit(session)).toBe('done')
    expect(cv.state).toBe('finished')
    expect(session.state.unsaved.map((one) => one.text)).toEqual(['late'])
  })
})

describe('coming back', () => {
  test('never starts another attempt', async () => {
    await open()
    dropSessions()
    // It ends just after the app has read that it runs.
    makeSlow('start', 1000)
    const resumed = resumeSession(1, null).catch(() => 'refused')
    await pass(500)
    cv.state = 'finished'
    await pass(2000)
    expect(await resumed).toBe('refused')
    expect(cv.started).toBe(1)
  })

  test('opens the page the student was on', async () => {
    const session = await open()
    await goTo(session, 2)
    dropSessions()
    await resumeAndPass()
    expect(sessionOf(1)!.state.page).toBe(2)
  })

  test('two quizzes can run: both save, and the one that ends first is said first', async () => {
    const first = await open()
    const second = await start(2)
    type(first, 1, 'one')
    type(second, 2, 'two')
    await pass(3000 + MOMENT)
    expect([cv.questions[1].text, cv.questions[2].text]).toEqual(['one', 'two'])
    expect(runningQuizzes().map((quiz) => quiz.cmid)).toEqual([1, 2])
    expect(sessionOf(1)).toBe(first)
  })

  test('nothing of an attempt stays after signing out, also from a save on its way', async () => {
    const session = await open()
    makeSlow('save', 2000)
    type(session, 1, 'mine')
    await pass(3500)
    dropSessions()
    await forgetKept()
    await pass(5000)
    expect([...storage.keys()]).toEqual([])
    expect(runningQuizzes()).toEqual([])
  })
})

async function resumeAndPass() {
  const resumed = resumeSession(1, null)
  await pass(2000)
  return resumed
}
