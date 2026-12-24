/**
 * What can cost a student an answer, a page or a whole attempt (`src/quiz/attempt/session.ts`),
 * against the API's rules in memory (`server.ts`).
 */
import { onlineManager } from '@tanstack/react-query'
import { beforeEach, describe, expect, test } from 'bun:test'

import type { UnsavedAnswers } from '../../src/quiz/attempt/kept'
import type { AttemptSession } from '../../src/quiz/attempt/session'
import { correctClock, frozen, pass, realNow, resetTime, settle } from '../clock'
import { appState, storage } from './phone'
import * as server from './server'
import {
  calls,
  cv,
  elsewhere,
  loseAnswers,
  loseRequests,
  unreadable,
  unreached,
  makeSlow,
  openQuiz,
  slowAnswers,
} from './server'

const { endOf, forgetAttempts, recallRunning, runningQuizzes } =
  await import('../../src/quiz/attempt/kept')
const { dropSessions, foundOver, openSession, resumeSession, sendKept, sessionOf } =
  await import('../../src/quiz/attempt/session')

const { steady } = await import('../../src/quiz/attempt/time')
const { endedAttempts, forgetEnded } = await import('../../src/quiz/attempt/ended')

const MINUTE = 60_000
/** A request takes 50 ms here; long enough for a few of them. */
const MOMENT = 700
/** With nothing to send, a phone lets other devices go first for less than this. */
const OTHERS = 15_000

async function open(settings: Parameters<typeof openQuiz>[0] = {}): Promise<AttemptSession> {
  openQuiz(settings)
  return start()
}
async function start(cmid = 1) {
  const askedAt = steady()
  const started = server.startAttempt(cmid, null, true)
  await pass(cv.takes)
  const session = (await openSession(server.theQuiz(cmid), (await started).page as never, askedAt))!
  await pass(MOMENT)
  return session
}
const type = (session: AttemptSession, slot: number, text: string) =>
  session.setDraft(slot, { text })
/** Lets the time pass until the attempt has only this much left. */
const untilLeft = (ms: number) => pass(cv.endsAt! - realNow() - ms)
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
  await forgetAttempts()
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
  await forgetAttempts()
  storage.clear()
  resetTime()
  appState('active')
  forgetEnded()
  // The app's start.
  await recallRunning()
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
    await pass(MINUTE)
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

describe('Check', () => {
  test("made, but it couldn't be read again: the question is read, and shows as checked", async () => {
    const session = await open()
    type(session, 1, 'frog')
    unreadable.check = 1
    const checked = session.check(1).then(
      () => 'done',
      () => 'failed',
    )
    await pass(MOMENT * 3)
    expect(await checked).toBe('done')
    expect(calls('check').length).toBe(1)
    expect(session.state.questions.get(1)?.input?.readOnly).toBe(true)
  })

  test('that Campus Virtual never got is told, and works the next time', async () => {
    const session = await open()
    type(session, 1, 'frog')
    unreached.check = 1
    const checked = session.check(1).catch(() => 'failed')
    await pass(MOMENT * 3)
    expect(await checked).toBe('failed')
    expect(cv.questions[1].closed).toBe(false)
    void session.check(1)
    await pass(MOMENT * 3)
    expect(cv.questions[1].closed).toBe(true)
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
    expect(await submit(session)).toBe('uploading')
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

  test("goes on when Next was made but the page after it couldn't be read", async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'one')
    unreadable.move = 1
    expect(await next(session)).toBe(true)
    expect(session.state.page).toBe(1)
    expect(calls('move').length).toBe(1)
    expect(cv.questions[1].text).toBe('one')
    expect(session.state.unsaved).toEqual([])
  })

  test('nor could it be read afterwards: the next press goes there, and nothing is lost', async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'one')
    unreadable.move = 1
    loseRequests.read = 1
    expect(await next(session)).toBe('failed')
    expect(cv.current).toBe(1)
    expect(await next(session)).toBe(true)
    expect(session.state.page).toBe(1)
    expect(cv.current).toBe(1)
    expect(session.state.unsaved).toEqual([])
  })

  test('Next that Campus Virtual never got is told, and goes the next time', async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'one')
    unreached.move = 1
    expect(await next(session)).toBe('failed')
    expect([session.state.page, cv.current]).toEqual([0, 0])
    expect(await next(session)).toBe(true)
    expect(session.state.page).toBe(1)
    expect(cv.questions[1].text).toBe('one')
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
    expect(await session.finish()).toBe('notYet')
    session.askFinish()
    await pass(200)
    expect(await session.finish()).toBe('notYet')
    expect(calls('finish').length).toBe(0)
  })

  test('pressed twice, it goes once', async () => {
    const session = await open()
    session.askFinish()
    await pass(1000)
    const pressed = Promise.all([session.finish(), session.finish()])
    await pass(MOMENT)
    expect(await pressed).toEqual(['done', 'notYet'])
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

  test("handed in, but it couldn't be read again: it says so once it can", async () => {
    const session = await open()
    type(session, 1, 'frog')
    unreadable.finish = 2
    session.askFinish()
    await pass(1000)
    const done = session.finish().catch(() => 'failed')
    await pass(10_000)
    expect(await done).toBe('done')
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
    const refused = [session.goTo(1), session.check(1)].map((job) =>
      job.catch((error: Error) => error.name),
    )
    void session.goTo(0)
    void session.refresh()
    void session.flag(1, true)
    await pass(20_000)
    expect(await Promise.all(refused)).toEqual(['Closing', 'Closing'])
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
    void resumeSession(1, null)
    await pass(OTHERS)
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
    expect(
      runningQuizzes()
        .map((quiz) => quiz.cmid)
        .sort(),
    ).toEqual([1, 2])
    expect(sessionOf(1)).toBe(first)
  })

  test('nothing of an attempt stays after signing out, also from a save on its way', async () => {
    const session = await open()
    makeSlow('save', 2000)
    type(session, 1, 'mine')
    await pass(3500)
    dropSessions()
    await forgetAttempts()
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

/** What the API refused because the attempt could only be handed in: the app should know by itself. */
const refusals = () => server.log.filter((entry) => entry.got === 'hand-in').length
const caught = (job: Promise<unknown>) => job.catch((error: Error) => error.name)
const essay = async (session: AttemptSession, slot = 1) => {
  cv.questions[slot].kind = 'essay'
  void session.refresh()
  await pass(MOMENT)
}
const upload = (session: AttemptSession, name = 'photo.jpg') =>
  caught(session.attach(1, [], [{ name } as never]))
/** Android ends the app at once, and the student opens it again. */
async function reopen() {
  dropSessions()
  const kept = new Map(storage)
  await forgetAttempts()
  for (const [key, value] of kept) storage.set(key, value)
  return sendKept()
}

describe('seconds before the end', () => {
  const taps: [string, (session: AttemptSession) => Promise<unknown>][] = [
    ['Finish', (session) => session.summary()],
    ['a page that was not read yet', (session) => session.goTo(1)],
    ['a flag', (session) => session.flag(1, true)],
    ['leaving the screen', (session) => session.flush()],
    ['a check', (session) => session.check(1)],
    ['the app comes back', async () => (appState('background'), appState('active'))],
  ]
  for (const overdue of ['autoAbandon', 'autoSubmit'] as const)
    for (const [name, tap] of taps)
      test(`${name}: the last answers and the attempt count (${overdue})`, async () => {
        const session = await open({ overdue, limit: MINUTE, takes: 1500 })
        await untilLeft(4000)
        type(session, 1, 'late')
        await untilLeft(1000)
        void caught(tap(session))
        await pass(20_000)
        expect(cv.state).toBe('finished')
        expect(cv.questions[1].text).toBe('late')
        expect(session.state.unsaved).toEqual([])
        expect(refusals()).toBe(0)
      })

  test('the next page of a sequential quiz: its answers go with the hand-in', async () => {
    const session = await open({ overdue: 'autoAbandon', limit: MINUTE, sequential: true })
    await untilLeft(4000)
    type(session, 1, 'late')
    await untilLeft(500)
    expect(await caught(session.moveOn(0))).toBe('Closing')
    await pass(20_000)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('late')
  })

  test('slow answers make it earlier', async () => {
    const session = await open({ overdue: 'autoAbandon', limit: 5 * MINUTE, takes: 12_000 })
    await untilLeft(11_000)
    expect(await caught(session.goTo(1))).toBe('Closing')
    await pass(MINUTE)
    expect(cv.state).toBe('finished')
    expect(refusals()).toBe(0)
  })

  test('only the API knows that it is that late: the same', async () => {
    const session = await open({ overdue: 'autoAbandon', limit: 5 * MINUTE })
    // The teacher closes the quiz earlier.
    cv.endsAt = realNow() + 6000
    type(session, 1, 'last')
    expect(await caught(Promise.all([session.goTo(1), pass(MOMENT)]))).toBe('Closing')
    await pass(20_000)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('last')
  })
})

describe('the clock', () => {
  for (const overdue of ['autoAbandon', 'autoSubmit'] as const)
    test(`an answer that took 25 s says nothing about the time left (${overdue})`, async () => {
      const session = await open({ overdue, limit: 2 * MINUTE })
      await untilLeft(70_000)
      slowAnswers.save = 25_000
      type(session, 1, 'a')
      await pass(30_000)
      slowAnswers.save = 0
      expect(Math.abs(session.left - (cv.endsAt! - realNow()))).toBeLessThan(100)
      await untilLeft(2000)
      type(session, 1, 'ab')
      await pass(MINUTE)
      expect(cv.state).toBe('finished')
      expect(cv.questions[1].text).toBe('ab')
    })

  test("the phone's clock is corrected past the end: the student goes on", async () => {
    const session = await open({ limit: 30 * MINUTE })
    correctClock(60 * MINUTE)
    type(session, 1, 'typed')
    await pass(5000)
    expect(cv.questions[1].text).toBe('typed')
    expect(session.state.timeUp).toBeNull()
    appState('background')
    appState('active')
    await pass(5000)
    expect(session.state.timeUp).toBeNull()
  })

  test("the phone's clock is set back: Next still works", async () => {
    const session = await open({ sequential: true })
    await pass(1000)
    correctClock(-60 * MINUTE)
    const moved = session.moveOn(0)
    await pass(MOMENT)
    expect(await moved).toBe(true)
  })

  test('the phone slept: its time went on', async () => {
    const session = await open({ limit: 30 * MINUTE })
    appState('background')
    // What `performance.now` doesn't count while the phone sleeps.
    const { now } = performance
    const stood = now()
    performance.now = () => stood
    await pass(10 * MINUTE)
    performance.now = () => now() - 10 * MINUTE
    appState('active')
    expect(Math.abs(session.left - (cv.endsAt! - realNow()))).toBeLessThan(1000)
  })
})

describe('after the app was closed', () => {
  test('an attempt with everything saved is handed in on time all the same', async () => {
    const session = await open({ overdue: 'autoAbandon', limit: 5 * MINUTE })
    type(session, 1, 'saved')
    await pass(5000)
    const stop = await reopen()
    await untilLeft(-MINUTE + 5000)
    server.expire()
    expect(cv.state).toBe('finished')
    stop()
  })

  test('opened within the minute after the end: handed in, nothing reads it first', async () => {
    const session = await open({ overdue: 'autoAbandon', limit: MINUTE })
    type(session, 1, 'saved')
    await pass(5000)
    dropSessions()
    await untilLeft(-20_000)
    const stop = await reopen()
    // The countdown's notification, tapped at the same moment.
    const resumed = resumeSession(1, null)
    await pass(5000)
    expect(await resumed).toBe(false)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('saved')
    expect(runningQuizzes()).toEqual([])
    stop()
  })

  test('opened in its last seconds: handed in once they are over, with what waited', async () => {
    const session = await open({ overdue: 'autoAbandon', limit: MINUTE })
    await online(false)
    type(session, 1, 'offline')
    await pass(1000)
    dropSessions()
    await untilLeft(7000)
    await online(true)
    const stop = await reopen()
    await pass(12_000)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('offline')
    expect(unsaved()).toEqual([])
    stop()
  })

  test('two quizzes, one opened from a link before the phone has read what it kept', async () => {
    const first = await open()
    await start(2)
    await online(false)
    type(first, 1, 'first quiz')
    await pass(1000)
    dropSessions()
    const kept = new Map(storage)
    await forgetAttempts()
    for (const [key, value] of kept) storage.set(key, value)
    await online(true)
    const resumed = resumeSession(2, null)
    const stop = sendKept()
    await pass(5000)
    expect(await resumed).toBe(true)
    expect(new Set(runningQuizzes().map((quiz) => quiz.cmid))).toEqual(new Set([1, 2]))
    expect(cv.questions[1].text).toBe('first quiz')
    stop()
  })

  test("a copy of the quiz from before the attempt doesn't say that it is over", async () => {
    const session = await open()
    await online(false)
    type(session, 1, 'offline')
    await pass(1000)
    const stop = await reopen()
    await foundOver({ ...(server.theQuiz() as object), attempts: [] } as never)
    expect(unsaved()).toEqual([])
    await online(true)
    await pass(MOMENT)
    expect(cv.questions[1].text).toBe('offline')
    stop()
  })

  test('answers lost twice in one attempt are all kept to read', async () => {
    const session = await open({ sequential: true })
    await online(false)
    type(session, 1, 'on page 1')
    await pass(1000)
    cv.current = 1
    let stop = await reopen()
    await online(true)
    await pass(MOMENT)
    expect(unsaved().map((one) => one.text)).toEqual(['on page 1'])
    stop()
    await online(false)
    type(sessionOf(1)!, 2, 'on page 2')
    await pass(1000)
    cv.current = 2
    stop = await reopen()
    await online(true)
    await pass(MOMENT)
    expect(unsaved().map((one) => one.text)).toEqual(['on page 1', 'on page 2'])
    stop()
  })

  test('signed out while an attempt is being resumed: nothing of it comes back', async () => {
    const session = await open()
    await online(false)
    type(session, 1, 'mine')
    await pass(1000)
    await online(true)
    const stop = await reopen()
    await pass(70)
    dropSessions()
    stop()
    await forgetAttempts()
    await pass(5000)
    expect(sessionOf(1)).toBeNull()
    expect(runningQuizzes()).toEqual([])
    expect([...storage.keys()]).toEqual([])
  })
})

describe('the answer given last counts', () => {
  test('a save of ours without an answer, a newer one from the laptop, then the end', async () => {
    const session = await open({ limit: 5 * MINUTE })
    await untilLeft(40_000)
    loseRequests.save = 1
    type(session, 1, 'older, on the phone')
    await pass(3100)
    await online(false)
    await pass(5000)
    elsewhere(1, 'newer, on the laptop')
    await untilLeft(-5000)
    await online(true)
    await pass(5000)
    expect(cv.questions[1].text).toBe('newer, on the laptop')
    expect(session.state.unsaved.map((one) => one.text)).toEqual(['older, on the phone'])
  })

  test('typed on after a save without an answer, and opened again after the end', async () => {
    const session = await open({ limit: MINUTE })
    await untilLeft(20_000)
    loseAnswers.save = 1
    type(session, 1, 'a')
    await pass(3100)
    await online(false)
    type(session, 1, 'ab, all of it')
    await pass(1000)
    dropSessions()
    await untilLeft(-20_000)
    await online(true)
    const stop = await reopen()
    await pass(5000)
    expect(cv.questions[1].text).toBe('ab, all of it')
    expect(unsaved()).toEqual([])
    stop()
  })

  test('typed while an upload was on its way, whose answer is lost', async () => {
    const session = await open()
    await essay(session)
    type(session, 1, 'First.')
    await pass(3000 + MOMENT)
    makeSlow('attach', 20_000)
    loseAnswers.attach = 1
    void upload(session)
    await pass(2000)
    type(session, 1, 'First. Second.')
    await pass(30_000)
    expect(shown(session, 1)).toBe('First. Second.')
    expect(cv.questions[1]).toMatchObject({ text: 'First. Second.', files: ['photo.jpg'] })
    expect(session.state.changedElsewhere).toBe(false)
    expect(session.state.unsaved).toEqual([])
  })

  test('the same, and another answer on that page is saved first', async () => {
    const session = await open({ pages: [[1, 2]] })
    await essay(session)
    type(session, 1, 'First.')
    await pass(3000 + MOMENT)
    slowAnswers.attach = 5000
    void upload(session)
    await pass(500)
    type(session, 1, 'First. Second.')
    type(session, 2, 'two')
    await pass(20_000)
    expect(cv.questions[1]).toMatchObject({ text: 'First. Second.', files: ['photo.jpg'] })
    expect(session.state.changedElsewhere).toBe(false)
  })

  test('the same, and the app is closed meanwhile', async () => {
    const session = await open()
    await essay(session)
    type(session, 1, 'First.')
    await pass(3000 + MOMENT)
    makeSlow('attach', 5000)
    void upload(session)
    await pass(2000)
    type(session, 1, 'First. Second.')
    await pass(1000)
    dropSessions()
    await pass(5000)
    const stop = await reopen()
    await pass(3000)
    expect(cv.questions[1]).toMatchObject({ text: 'First. Second.', files: ['photo.jpg'] })
    expect(sessionOf(1)!.state.changedElsewhere).toBe(false)
    expect(unsaved()).toEqual([])
    stop()
  })
})

describe('what Campus Virtual did not confirm is not called saved', () => {
  test('the attempt moved on elsewhere: the answer that never got in is named', async () => {
    const session = await open({ sequential: true })
    loseRequests.save = 1
    type(session, 1, 'typed on the phone')
    await pass(3000 + MOMENT)
    cv.current = 1
    const moved = session.moveOn(0)
    await pass(MOMENT)
    expect(await moved).toBe(true)
    expect(session.state.page).toBe(1)
    expect(cv.questions[1].text).toBe('')
    expect(unsaved().map((one) => one.text)).toEqual(['typed on the phone'])
  })

  test('a move whose answer was lost was made: its answers are in, also after coming back', async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'one')
    await pass(1000)
    loseAnswers.move = 1
    loseRequests.read = 1
    void caught(session.moveOn(0))
    await pass(2000)
    void session.refresh()
    await pass(MOMENT)
    expect(session.state.page).toBe(1)
    expect(cv.questions[1].text).toBe('one')
    expect(session.state.unsaved).toEqual([])
  })

  test('the same after a restart', async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'one')
    await pass(1000)
    loseAnswers.move = 1
    loseRequests.read = 1
    void caught(session.moveOn(0))
    await pass(2000)
    const stop = await reopen()
    await pass(3000)
    expect(cv.questions[1].text).toBe('one')
    expect(unsaved()).toEqual([])
    stop()
  })

  test('an API that says nothing about the answers: they may be missing', async () => {
    const session = await open({ limit: MINUTE })
    await untilLeft(5000)
    type(session, 1, 'late')
    server.saysNoLeftOut()
    await pass(10_000)
    expect(cv.state).toBe('finished')
    expect(unsaved().map((one) => one.text)).toEqual(['late'])
  })
})

describe('files at the end', () => {
  test('still on their way: named, on the result and on the card', async () => {
    const session = await open({ limit: MINUTE })
    await essay(session)
    await untilLeft(30_000)
    makeSlow('attach', 2 * MINUTE)
    void upload(session)
    await pass(5 * MINUTE)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].files).toEqual([])
    const missing = [{ slot: 1, number: '1', text: null, files: ['photo.jpg'] }]
    expect(session.state.unsaved).toEqual(missing)
    expect(unsaved()).toEqual(missing)
  })

  test('arrived in the last seconds: they go in with the hand-in, and so does the text', async () => {
    const session = await open({ limit: MINUTE })
    await essay(session)
    await untilLeft(30_000)
    makeSlow('attach', 25_000)
    void upload(session)
    await untilLeft(3000)
    type(session, 1, 'typed meanwhile')
    await pass(20_000)
    expect(cv.questions[1]).toMatchObject({ text: 'typed meanwhile', files: ['photo.jpg'] })
    expect(session.state.unsaved).toEqual([])
  })

  test('arriving just after the end: waited for', async () => {
    const session = await open({ limit: MINUTE })
    await essay(session)
    await untilLeft(30_000)
    makeSlow('attach', 32_000)
    void upload(session)
    await pass(MINUTE)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].files).toEqual(['photo.jpg'])
    expect(session.state.unsaved).toEqual([])
  })

  test('the app was closed while they were on their way: what is missing is said', async () => {
    const session = await open()
    await essay(session)
    loseRequests.attach = 1
    makeSlow('attach', 5000)
    void upload(session)
    await pass(1000)
    const stop = await reopen()
    // Nothing waits and it has no end: the student opens it.
    void resumeSession(1, null)
    await pass(MOMENT)
    expect(sessionOf(1)!.state.unsaved[0]?.files).toEqual(['photo.jpg'])
    // Added again: nothing is missing.
    makeSlow('attach', 50)
    loseRequests.attach = 0
    void upload(sessionOf(1)!)
    await pass(MOMENT)
    expect(cv.questions[1].files).toEqual(['photo.jpg'])
    expect(unsaved()).toEqual([])
    stop()
  })

  test('Finish pressed while the text is still being saved: Submit says that they are coming', async () => {
    const session = await open()
    await essay(session)
    type(session, 1, 'text')
    makeSlow('save', 3000)
    makeSlow('attach', MINUTE)
    void upload(session)
    expect(session.state.uploading.has(1)).toBe(true)
    await pass(5000)
    expect(await submit(session)).toBe('uploading')
    expect(cv.state).toBe('inProgress')
  })
})

describe('blanks', () => {
  const blank = (value: string) => ({ parts: { sub1: [value] } })
  const open1 = async () => {
    const session = await open()
    cv.questions[1].kind = 'gaps'
    void session.refresh()
    await pass(MOMENT)
    return session
  }
  test('a space at the end stays while typing goes on', async () => {
    const session = await open1()
    makeSlow('save', 1000)
    session.setDraft(1, blank('red '))
    await pass(3300)
    session.setDraft(1, blank('red fox'))
    await pass(1000)
    expect(session.state.drafts.get(1)).toEqual(blank('red fox'))
    await pass(10_000)
    expect(cv.questions[1].text).toBe('red fox')
    expect(session.state.changedElsewhere).toBe(false)
  })

  test('it stays in the field after the save too, and Check works at once', async () => {
    const session = await open1()
    session.setDraft(1, blank('red '))
    await pass(4000)
    expect(session.state.drafts.get(1)).toEqual(blank('red '))
    void session.check(1)
    await pass(MOMENT)
    expect(calls('check').length).toBe(1)
  })
})

test("an essay on the page that wasn't changed stays as it is there", async () => {
  const session = await open({ sequential: true })
  await essay(session)
  cv.questions[1].text = '<table>…</table>'
  await pass(1000)
  void session.moveOn(0)
  await pass(MOMENT)
  expect(cv.current).toBe(1)
  expect(cv.questions[1].text).toBe('<table>…</table>')
})

test("a grace period's last second, and a moment after it: Submit still counts", async () => {
  const session = await open({ overdue: 'gracePeriod', limit: MINUTE, grace: MINUTE })
  type(session, 1, 'one')
  await untilLeft(-MINUTE - 2000)
  expect(session.state.timeUp).toBe('grace')
  expect(await session.summary()).toBeNull()
  expect(await submit(session)).toBe('done')
  expect(cv.state).toBe('finished')
  expect(cv.questions[1].text).toBe('one')
})

describe('Submit, after it failed', () => {
  test('tapped again in the dialog that stayed open, it goes', async () => {
    const session = await open()
    loseRequests.finish = 2
    session.askFinish()
    await pass(1000)
    const first = caught(session.finish())
    await pass(6000)
    expect(await first).toBe('TypeError')
    const second = session.finish()
    await pass(3000)
    expect(await second).toBe('done')
    expect(cv.state).toBe('finished')
  })
})

describe('the app starts again and its first request fails', () => {
  for (const overdue of ['autoSubmit', 'gracePeriod', 'autoAbandon'] as const)
    test(`it goes on trying, and hands in on time (${overdue})`, async () => {
      const session = await open({ limit: 5 * MINUTE, overdue })
      await online(false)
      type(session, 1, 'work')
      await pass(1000)
      onlineManager.setOnline(true)
      loseRequests.quiz = 1
      const stop = await reopen()
      await pass(5000)
      expect(sessionOf(1)).not.toBeNull()
      expect(cv.questions[1].text).toBe('work')
      await untilLeft(-20_000)
      expect(cv.state).toBe(overdue === 'gracePeriod' ? 'overdue' : 'finished')
      stop()
    })

  test('the hand-in after a late start fails: again', async () => {
    const session = await open({ limit: MINUTE, overdue: 'autoAbandon' })
    type(session, 1, 'saved')
    await pass(5000)
    dropSessions()
    await untilLeft(-19_000)
    loseRequests.finish = 1
    const stop = await reopen()
    await pass(10_000)
    expect(cv.state).toBe('finished')
    stop()
  })

  test('the attempt stays known until something says how it ended', async () => {
    await open({ limit: MINUTE, overdue: 'autoAbandon' })
    dropSessions()
    loseRequests.quiz = 1000
    const stop = await reopen()
    await pass(10 * MINUTE)
    expect(runningQuizzes().length).toBe(1)
    server.expire()
    loseRequests.quiz = 0
    await pass(MINUTE)
    expect(runningQuizzes()).toEqual([])
    expect(endedAttempts().map((one) => [one.name, one.state])).toEqual([['Lab test', 'abandoned']])
    stop()
  })
})

describe("an essay's text and its files", () => {
  const written = async () => {
    const session = await open()
    await essay(session)
    type(session, 1, 'First.')
    await pass(4000)
    return session
  }
  test('a file is taken out a second after typing: the text goes first', async () => {
    const session = await written()
    void upload(session, 'old.jpg')
    await pass(4000)
    expect(cv.questions[1].files).toEqual(['old.jpg'])
    type(session, 1, 'First. Second paragraph.')
    await pass(1000)
    void session.attach(1, [], [])
    await pass(10_000)
    expect(cv.questions[1].files).toEqual([])
    expect(cv.questions[1].text).toBe('First. Second paragraph.')
    expect(shown(session, 1)).toBe('First. Second paragraph.')
    expect(session.state.changedElsewhere).toBe(false)
  })

  test('the save before them got lost: it goes again, then they do', async () => {
    const session = await written()
    type(session, 1, 'First. Second paragraph.')
    loseRequests.save = 1
    void upload(session)
    await pass(10_000)
    expect(cv.questions[1].text).toBe('First. Second paragraph.')
    expect(cv.questions[1].files).toEqual(['photo.jpg'])
    expect(session.state.changedElsewhere).toBe(false)
  })

  test("the text can't be saved: they don't go either, and both can later", async () => {
    const session = await written()
    type(session, 1, 'First. Second paragraph.')
    loseRequests.save = 2
    const failed = upload(session)
    await pass(2000)
    expect(await failed).toBe('Error')
    expect(calls('attach').length).toBe(0)
    expect(session.state.uploading.size).toBe(0)
    await pass(5000)
    expect(cv.questions[1].text).toBe('First. Second paragraph.')
    void upload(session)
    await pass(2000)
    expect(cv.questions[1].files).toEqual(['photo.jpg'])
    expect(session.state.unsaved).toEqual([])
  })
})

describe('a phone with nothing left to send', () => {
  for (const overdue of ['autoSubmit', 'gracePeriod', 'autoAbandon'] as const)
    test(`lets the laptop bring its last answers first (${overdue})`, async () => {
      await open({ limit: MINUTE, overdue })
      await untilLeft(-3000)
      expect(cv.state).toBe('inProgress')
      const laptop = server.finishAttempt(1, 7, {
        confirm: false,
        timeUp: true,
        answers: [
          {
            slot: 1,
            sequenceCheck: 1,
            text: 'laptop',
            typedAt: new Date(realNow() - 4000).toISOString(),
          },
        ],
      })
      await pass(MOMENT)
      expect((await laptop).leftOut).toEqual([])
      await pass(OTHERS)
      expect(cv.questions[1].text).toBe('laptop')
      expect(cv.state).toBe(overdue === 'gracePeriod' ? 'overdue' : 'finished')
    })

  test('hands in by itself after about 10 s, when nobody else did', async () => {
    const session = await open({ limit: MINUTE, overdue: 'autoSubmit' })
    await untilLeft(-9000)
    expect(cv.state).toBe('inProgress')
    await untilLeft(-OTHERS)
    expect(cv.state).toBe('finished')
    expect(session.state.ended?.state).toBe('finished')
  })

  test('at once when the student leaves the app: nothing runs behind another one', async () => {
    await open({ limit: MINUTE, overdue: 'autoAbandon' })
    await untilLeft(-2000)
    appState('background')
    await pass(200)
    expect(cv.state).toBe('finished')
  })

  test('at once, too, when they leave while it still asks for more time', async () => {
    const session = await open({ limit: MINUTE, overdue: 'autoAbandon' })
    makeSlow('quiz', 3000)
    await untilLeft(-1500)
    appState('background')
    await pass(200)
    expect(cv.state).toBe('finished')
    expect(session.state.ended?.state).toBe('finished')
  })

  test('an answer about more time that never comes costs seconds, not the attempt', async () => {
    await open({ limit: MINUTE, overdue: 'autoAbandon' })
    makeSlow('quiz', 10 * MINUTE)
    await untilLeft(-20_000)
    expect(cv.state).toBe('finished')
  })

  test('the teacher gave more time: the student goes on within a second', async () => {
    const session = await open({ limit: MINUTE })
    await pass(30_000)
    cv.endsAt = cv.endsAt! + 10 * MINUTE
    await pass(31_000)
    expect(session.state.timeUp).toBeNull()
    expect(cv.state).toBe('inProgress')
  })

  test('with an answer that waits it goes at once', async () => {
    const session = await open({ limit: MINUTE })
    await untilLeft(3000)
    type(session, 1, 'last')
    await untilLeft(-2000)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('last')
  })
})

describe('how long answers take', () => {
  test('one that was slow shuts nothing early', async () => {
    const session = await open({ limit: 10 * MINUTE })
    slowAnswers.read = 28_000
    void session.goTo(1)
    await pass(30_000)
    slowAnswers.read = 0
    await untilLeft(25_000)
    const next = caught(session.goTo(2))
    await pass(1000)
    expect(await next).toBe(undefined)
    expect(session.state.page).toBe(2)
  })

  test('nor does one that came while the phone was locked', async () => {
    const session = await open({ limit: 10 * MINUTE })
    for (const text of ['a', 'ab']) {
      type(session, 1, text)
      await pass(500)
      appState('background')
      await frozen(MINUTE, { sleeping: true })
      appState('active')
      await pass(5000)
    }
    await untilLeft(25_000)
    const next = caught(session.goTo(1))
    await pass(1000)
    expect(await next).toBe(undefined)
  })
})

describe("the phone's clock was corrected while the app was away", () => {
  test('past the end: one answer sets it right, and the student goes on', async () => {
    const session = await open({ limit: 20 * MINUTE })
    await untilLeft(6 * MINUTE)
    appState('background')
    await pass(MINUTE)
    correctClock(10 * MINUTE)
    appState('active')
    await pass(3000)
    expect(session.state.timeUp).toBeNull()
    expect(Math.abs(session.left - (cv.endsAt! - realNow())) < 1000).toBe(true)
    type(session, 1, 'goes on')
    await pass(5000)
    expect(cv.questions[1].text).toBe('goes on')
    void session.goTo(1)
    await pass(MOMENT)
    expect(session.state.page).toBe(1)
  })

  test('to seconds before it: the same', async () => {
    const session = await open({ limit: 20 * MINUTE })
    await untilLeft(6 * MINUTE)
    appState('background')
    await pass(MINUTE)
    correctClock(5 * MINUTE - 5000)
    appState('active')
    await pass(1000)
    expect(session.closing).toBe(false)
    expect(Math.abs(session.left - (cv.endsAt! - realNow())) < 1000).toBe(true)
  })
})

describe('a grace period', () => {
  test('is said with its own end: until then only the student can hand it in', async () => {
    const session = await open({ limit: 5 * MINUTE, overdue: 'gracePeriod', grace: 10 * MINUTE })
    const [before] = runningQuizzes()
    expect(before.overdue).toBe('gracePeriod')
    expect(endOf(before, realNow())).toEqual({ at: before.endsAt, toSubmit: false })
    expect(before.submitBy! - before.endsAt!).toBe(10 * MINUTE)
    await untilLeft(-20_000)
    expect(session.state.timeUp).toBe('grace')
    const [after] = runningQuizzes()
    expect(endOf(after, realNow())).toEqual({ at: before.submitBy, toSubmit: true })
    expect([after.endsAt, after.submitBy]).toEqual([before.submitBy, before.submitBy])
  })
})

describe('opened in its last seconds', () => {
  test('it is not ended before its time, while a laptop may still be used', async () => {
    const session = await open({ limit: 5 * MINUTE })
    type(session, 1, 'phone')
    await pass(4000)
    dropSessions()
    await untilLeft(7000)
    const stop = await reopen()
    await untilLeft(-1000)
    expect(cv.state).toBe('inProgress')
    await untilLeft(-OTHERS)
    expect(cv.state).toBe('finished')
    stop()
  })

  test('nor when the student leaves again before its end', async () => {
    await open({ limit: 5 * MINUTE })
    dropSessions()
    await untilLeft(6000)
    const stop = await reopen()
    await untilLeft(3000)
    appState('background')
    appState('active')
    await untilLeft(200)
    expect(cv.state).toBe('inProgress')
    await untilLeft(-OTHERS)
    expect(cv.state).toBe('finished')
    stop()
  })

  test('with answers that wait it goes at the end, not before', async () => {
    const session = await open({ limit: 5 * MINUTE })
    await online(false)
    type(session, 1, 'phone')
    await pass(1000)
    dropSessions()
    await untilLeft(7000)
    await online(true)
    const stop = await reopen()
    await untilLeft(300)
    expect(cv.state).toBe('inProgress')
    await untilLeft(-2000)
    expect(cv.state).toBe('finished')
    expect(cv.questions[1].text).toBe('phone')
    stop()
  })
})

describe('Next without an answer, and the page turned on the laptop', () => {
  test("the phone's answer isn't there: it is named", async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'phone answer')
    await pass(1000)
    loseRequests.move = 1
    loseRequests.read = 1
    loseRequests.save = 9
    void caught(session.moveOn(0))
    await pass(2000)
    cv.current = 1
    loseRequests.save = 0
    void session.refresh()
    await pass(3000)
    expect(session.state.page).toBe(1)
    expect(cv.questions[1].text).toBe('')
    expect(session.state.unsaved.map((one) => one.text)).toEqual(['phone answer'])
  })

  test("the summary can't be read: the next page's answers are saved all the same", async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'one')
    await pass(1000)
    loseAnswers.move = 1
    loseRequests.summary = 1000
    void caught(session.moveOn(0))
    await pass(3000)
    expect(session.state.page).toBe(1)
    type(session, 2, 'two')
    await pass(5000)
    expect([cv.questions[1].text, cv.questions[2].text]).toEqual(['one', 'two'])
    loseRequests.summary = 0
    await pass(2 * MINUTE)
    expect(session.state.waiting.size).toBe(0)
    expect(session.state.unsaved).toEqual([])
  })

  test('the same after the app was closed', async () => {
    const session = await open({ sequential: true })
    type(session, 1, 'phone answer')
    await pass(1000)
    loseRequests.move = 1
    loseRequests.read = 1
    loseRequests.save = 9
    void caught(session.moveOn(0))
    await pass(2000)
    dropSessions()
    cv.current = 1
    loseRequests.save = 0
    const stop = await reopen()
    await pass(3000)
    expect(sessionOf(1)!.state.unsaved.map((one) => one.text)).toEqual(['phone answer'])
    stop()
  })
})

describe('ended while the student was elsewhere', () => {
  test('handed in at the start of the app: told there, with what may be missing', async () => {
    const session = await open({ limit: MINUTE })
    await online(false)
    type(session, 1, 'too late')
    await pass(1000)
    dropSessions()
    await untilLeft(-3 * MINUTE)
    server.expire()
    await online(true)
    const stop = await reopen()
    await pass(MOMENT)
    expect(endedAttempts().map((one) => [one.state, one.missing.map((m) => m.number)])).toEqual([
      ['finished', ['1']],
    ])
    stop()
  })

  test('elsewhere in the app: told; on its own screen it says it there', async () => {
    const away = await open({ limit: MINUTE })
    away.show(true)
    away.show(false)
    await untilLeft(-OTHERS)
    expect(endedAttempts().length).toBe(1)
    forgetEnded(1)
    dropSessions()
    const there = await open({ limit: MINUTE })
    there.show(true)
    await untilLeft(-OTHERS)
    expect(there.state.ended?.state).toBe('finished')
    expect(endedAttempts()).toEqual([])
  })

  test('its grace period ran out: told once Campus Virtual says so, not before', async () => {
    const session = await open({ limit: MINUTE, overdue: 'gracePeriod', grace: MINUTE })
    await pass(4 * MINUTE)
    expect(session.state.timeUp).toBe('asking')
    expect(runningQuizzes().length).toBe(1)
    expect(endedAttempts()).toEqual([])
    server.expire()
    await pass(MINUTE + MOMENT)
    expect(session.state.timeUp).toBe('abandon')
    expect(endedAttempts().map((one) => one.state)).toEqual(['abandoned'])
    expect(runningQuizzes()).toEqual([])
  })

  test('nothing of it stays for the next student', async () => {
    await open({ limit: MINUTE })
    await untilLeft(-OTHERS)
    expect(endedAttempts().length).toBe(1)
    dropSessions()
    expect(endedAttempts()).toEqual([])
  })
})

describe('what only Campus Virtual knows about a grace period', () => {
  const inGrace = { limit: MINUTE, overdue: 'gracePeriod', grace: 5 * MINUTE } as const
  const onLaptop = async () => {
    void server.finishAttempt(1, 7, { confirm: true, timeUp: false, answers: [] })
    await pass(MOMENT)
  }

  test('submitted on a laptop: it says that, not that the attempt is lost', async () => {
    const session = await open(inGrace)
    type(session, 1, 'one')
    await untilLeft(-20_000)
    await onLaptop()
    await pass(6 * MINUTE)
    expect(session.state.ended?.state).toBe('finished')
    expect(endedAttempts().map((one) => [one.state, one.missing])).toEqual([['finished', []]])
  })

  test('the teacher gave more time in it: the student can go on submitting', async () => {
    const session = await open(inGrace)
    await untilLeft(-30_000)
    cv.graceEndsAt! += 10 * MINUTE
    await untilLeft(-7 * MINUTE)
    expect(session.state.timeUp).toBe('grace')
    expect(session.leftAt(0) > 7 * MINUTE).toBe(true)
    expect(await submit(session)).toBe('done')
    expect(cv.state).toBe('finished')
  })

  test('asked again as soon as the app or the connection is back', async () => {
    const session = await open(inGrace)
    await untilLeft(-20_000)
    await online(false)
    // Submitted on a laptop meanwhile.
    cv.state = 'finished'
    await pass(20 * MINUTE)
    expect(session.state.timeUp).toBe('asking')
    await online(true)
    await pass(MOMENT)
    expect(session.state.ended?.state).toBe('finished')
  })

  test('from the first moment it says that only the student can submit, who can at once', async () => {
    const session = await open(inGrace)
    type(session, 1, 'one')
    const said: unknown[] = []
    session.subscribe(() => said.push(session.state.timeUp))
    await untilLeft(-300)
    expect(session.state.timeUp).toBe('grace')
    expect(session.leftAt(0) > 4 * MINUTE).toBe(true)
    expect(await submit(session)).toBe('done')
    expect(said.includes('ending')).toBe(false)
    expect([cv.state, cv.questions[1].text]).toEqual(['finished', 'one'])
  })

  test('more time for the answers, given just before the end: they go on', async () => {
    const session = await open(inGrace)
    await untilLeft(2000)
    cv.endsAt! += 10 * MINUTE
    await untilLeft(10 * MINUTE - 5000)
    expect(session.state.timeUp).toBeNull()
    expect(cv.state).toBe('inProgress')
  })
})

describe('how long others go first', () => {
  const handedIn = async (overdue: 'autoSubmit' | 'autoAbandon') => {
    const session = await open({ limit: MINUTE, overdue })
    let after = 0
    await untilLeft(0)
    while (!session.state.ended && after < MINUTE) {
      await pass(100)
      after += 100
    }
    return after
  }

  test('a few seconds only where a late attempt does not count', async () => {
    const after = await handedIn('autoAbandon')
    expect(after >= 3000 && after < 4500).toBe(true)
  })

  test('ten and more where it is submitted by itself', async () => {
    const after = await handedIn('autoSubmit')
    expect(after >= 10_000 && after < 14_500).toBe(true)
  })

  test('the same after the app was closed', async () => {
    for (const [overdue, least, most] of [
      ['autoAbandon', 3000, 4600],
      ['autoSubmit', 10_000, 14_600],
    ] as const) {
      const session = await open({ limit: 5 * MINUTE, overdue })
      type(session, 1, 'one')
      await pass(5000)
      await untilLeft(6000)
      const stop = await reopen()
      await untilLeft(-least + 100)
      expect(cv.state).toBe('inProgress')
      await untilLeft(-most)
      expect(cv.state).toBe('finished')
      stop()
      dropSessions()
      await forgetAttempts()
      await recallRunning()
    }
  })

  test('back 56 seconds after it on a slow connection: straight to the hand-in', async () => {
    const session = await open({ limit: MINUTE, overdue: 'autoAbandon', takes: 1500 })
    type(session, 1, 'one')
    await pass(15_000)
    await untilLeft(12_000)
    appState('background')
    await frozen(12_000 + 56_000, { sleeping: true })
    appState('active')
    await pass(20_000)
    expect(cv.state).toBe('finished')
    expect(session.state.ended?.state).toBe('finished')
  })
})

describe('done, but not read again', () => {
  const essay = async () => {
    const session = await open()
    cv.questions[1].kind = 'essay'
    void session.refresh()
    await pass(MOMENT)
    return session
  }
  const files = (session: AttemptSession) =>
    session.state.questions.get(1)!.input!.essay!.files.map((file) => file.name)
  const attach = async (session: AttemptSession, keep: string[], ...names: string[]) => {
    const job = session.attach(1, keep, names.map((name) => ({ name })) as never).then(
      () => null,
      (error: Error) => error,
    )
    await pass(3000)
    return job
  }

  test("an essay's photo shows up all the same", async () => {
    const session = await essay()
    unreadable.attach = 1
    expect(await attach(session, [], 'one.jpg')).toBeNull()
    expect(files(session)).toEqual(['one.jpg'])
  })

  test("while it can't be shown, another one doesn't take its place", async () => {
    const session = await essay()
    unreadable.attach = 1
    loseRequests.read = 1
    expect(await attach(session, [], 'one.jpg')).not.toBeNull()
    expect(files(session)).toEqual([])
    // Still not to be read: nothing goes that would replace it.
    loseRequests.read = 1
    expect(await attach(session, [], 'two.jpg')).not.toBeNull()
    expect(cv.questions[1].files).toEqual(['one.jpg'])
    expect(await attach(session, [], 'two.jpg')).toBeNull()
    expect(cv.questions[1].files).toEqual(['one.jpg', 'two.jpg'])
    expect(files(session)).toEqual(['one.jpg', 'two.jpg'])
    // Seen now: taken away, it stays away.
    expect(await attach(session, ['two.jpg'])).toBeNull()
    expect(cv.questions[1].files).toEqual(['two.jpg'])
  })

  test('the same when the reply itself was lost', async () => {
    const session = await essay()
    loseAnswers.attach = 1
    loseRequests.read = 1
    expect(await attach(session, [], 'one.jpg')).not.toBeNull()
    // Added again, as it was said to have failed.
    expect(await attach(session, [], 'one.jpg', 'two.jpg')).toBeNull()
    expect(cv.questions[1].files).toEqual(['one.jpg', 'two.jpg'])
  })

  test('a flag stays as it was set', async () => {
    const session = await open()
    unreadable.flag = 1
    await Promise.all([session.flag(1, true), pass(MOMENT)])
    expect(session.state.questions.get(1)!.flagged).toBe(true)
  })
})

describe('after the app was closed', () => {
  test("the hand-in's reply is lost: asked again, it says that all is in", async () => {
    const session = await open({ limit: MINUTE })
    await untilLeft(3000)
    type(session, 1, 'last')
    await pass(500)
    dropSessions()
    await untilLeft(-3000)
    loseAnswers.finish = 1
    const stop = await reopen()
    await pass(10_000)
    expect(cv.questions[1].text).toBe('last')
    expect(endedAttempts().map((one) => [one.state, one.missing])).toEqual([['finished', []]])
    expect(unsaved()).toEqual([])
    stop()
  })

  test('closed once more before it could ask: the next start asks', async () => {
    const session = await open({ limit: MINUTE })
    await untilLeft(3000)
    type(session, 1, 'last')
    await pass(500)
    dropSessions()
    await untilLeft(-3000)
    loseAnswers.finish = 1
    ;(await reopen())()
    await pass(500)
    const stop = await reopen()
    await pass(3000)
    expect(endedAttempts().map((one) => [one.state, one.missing])).toEqual([['finished', []]])
    expect(runningQuizzes()).toEqual([])
    stop()
  })

  test('more time was given meanwhile: it is not ended early', async () => {
    const session = await open({ limit: 2 * MINUTE })
    type(session, 1, 'one')
    await pass(5000)
    dropSessions()
    cv.endsAt! += 10 * MINUTE
    await untilLeft(7500)
    const stop = await reopen()
    await untilLeft(100)
    expect(cv.state).toBe('inProgress')
    await untilLeft(-OTHERS)
    expect(cv.state).toBe('finished')
    stop()
  })
})

describe('a quiz that ends because it closes: Campus Virtual hides its rules after that', () => {
  const closing = { limit: 5 * MINUTE, closes: true, grace: 5 * MINUTE } as const
  /** What the phone shows as left, against what there is. */
  const isRight = (session: AttemptSession) =>
    Math.abs(session.leftAt(0) - (cv.graceEndsAt! - realNow())) < 2000

  test('its grace period runs its full time here too', async () => {
    const session = await open({ ...closing, overdue: 'gracePeriod' })
    type(session, 1, 'one')
    await untilLeft(2000)
    appState('background')
    await frozen(70_000, { sleeping: true })
    // Moodle's own clockwork began it.
    server.expire()
    appState('active')
    await pass(20_000)
    expect(cv.state).toBe('overdue')
    expect(session.state.timeUp).toBe('grace')
    expect(isRight(session)).toBe(true)
    expect(session.submitBy !== null).toBe(true)
    await untilLeft(-4 * MINUTE)
    expect(session.state.timeUp).toBe('grace')
    expect(await submit(session)).toBe('done')
    expect(cv.state).toBe('finished')
  })

  test('and after the app was closed and opened again', async () => {
    const before = await open({ ...closing, overdue: 'gracePeriod' })
    type(before, 1, 'one')
    await pass(5000)
    dropSessions()
    await untilLeft(-70_000)
    server.expire()
    const stop = await reopen()
    await pass(MOMENT)
    const session = sessionOf(1)!
    expect(session.state.timeUp).toBe('grace')
    expect(isRight(session)).toBe(true)
    await pass(3 * MINUTE)
    expect(session.state.timeUp).toBe('grace')
    expect(await submit(session)).toBe('done')
    expect(cv.state).toBe('finished')
    stop()
  })

  test('where a late attempt does not count it is handed in after 3 to 4 seconds', async () => {
    const session = await open({ ...closing, overdue: 'autoAbandon' })
    type(session, 1, 'one')
    await pass(5000)
    dropSessions()
    await untilLeft(-500)
    const stop = await reopen()
    await untilLeft(-2900)
    expect(cv.state).toBe('inProgress')
    await untilLeft(-4700)
    expect(cv.state).toBe('finished')
    stop()
  })
})

describe('the time shown at the end of a grace period', () => {
  test('opened after it: none is left, and Submit is still tried', async () => {
    const before = await open({ limit: MINUTE, overdue: 'gracePeriod', grace: MINUTE })
    await untilLeft(-20_000)
    expect(before.state.timeUp).toBe('grace')
    dropSessions()
    await untilLeft(-80_000)
    const stop = await reopen()
    await pass(MOMENT)
    const session = sessionOf(1)!
    expect(session.leftAt(0)).toBe(0)
    expect(session.state.timeUp).toBe('grace')
    expect(await submit(session)).toBe('done')
    expect(cv.state).toBe('finished')
    stop()
  })

  test('the same when the quiz has closed and hides its rules: until when is still said', async () => {
    await open({ limit: MINUTE, overdue: 'gracePeriod', grace: MINUTE, closes: true })
    await untilLeft(-20_000)
    dropSessions()
    await untilLeft(-66_000)
    const stop = await reopen()
    await pass(MOMENT)
    const session = sessionOf(1)!
    expect(session.leftAt(0)).toBe(0)
    expect(session.submitBy !== null).toBe(true)
    expect(await submit(session)).toBe('done')
    expect(cv.state).toBe('finished')
    stop()
  })

  test("the phone's clock was set forward meanwhile: right again after one answer", async () => {
    const session = await open({ limit: MINUTE, overdue: 'gracePeriod', grace: 5 * MINUTE })
    await untilLeft(-20_000)
    appState('background')
    await pass(MINUTE)
    correctClock(20 * MINUTE)
    appState('active')
    await pass(MOMENT)
    expect(session.state.timeUp).toBe('grace')
    expect(Math.abs(session.leftAt(0) - (cv.graceEndsAt! - realNow())) < 2000).toBe(true)
    expect(session.state.ended).toBeNull()
  })
})
