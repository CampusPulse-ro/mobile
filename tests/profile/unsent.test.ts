import '../assign/phone'

import { beforeEach, expect, mock, test } from 'bun:test'

import { disk } from '../assign/phone'

let waiting = 0
mock.module('@/messages/outbox', () => ({ waitingMessages: () => waiting }))
mock.module('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, getAllKeys: async () => [], multiRemove: async () => null },
}))
const { addFiles, clearAllStages, putTextAside, setText } =
  await import('../../src/activity/assign/staging')
const { queryClient } = await import('@/api/queryClient')
const { forgetKept, keepAnswers } = await import('../../src/forms/kept')
const { notRunning, setRunning } = await import('../../src/quiz/attempt/kept')
const { isAnything, isUnsent, unsentWork } = await import('../../src/profile/unsent')

beforeEach(() => {
  clearAllStages()
  forgetKept()
  disk.clear()
  queryClient.clear()
  waiting = 0
})

test('nothing waits: nothing to ask', () => {
  setText('chat-7', '  \n')
  // The text as Campus Virtual has it: they typed and took it back.
  queryClient.setQueryData(['campusVirtual', 'assignment', 2, 26], {
    assignment: { name: 'Essay' },
    submission: { text: 'As it is' },
  })
  setText('2-26', 'As it is')
  expect(isAnything(unsentWork())).toBe(false)
})

test('a text put aside for the one on Campus Virtual is still theirs', () => {
  setText('2-26', 'My own words')
  putTextAside('2-26')
  expect(unsentWork().handIns).toEqual([null])
})

test('answers that were sent and did not arrive are named', () => {
  const page = { page: 2, hasNext: false, hasPrevious: true }
  keepAnswers('questionnaire-204', {
    name: 'Lab feedback',
    page,
    drafts: {},
    what: '{}',
    before: null,
  })
  expect(unsentWork().answers).toEqual(['Lab feedback'])
  expect(isAnything(unsentWork())).toBe(true)
  forgetKept()
  expect(isAnything(unsentWork())).toBe(false)
})

test('names every assignment, and counts messages and drafts', () => {
  queryClient.setQueryData(
    ['campusVirtual', 'assignments'],
    [{ id: 5, courseId: 3, name: 'Lab 2' }],
  )
  disk.set('picked/a.c', 'int')
  addFiles('3-5', [{ uri: 'picked/a.c', name: 'a.c', mimeType: 'text/plain' }])
  setText('9-1', 'A text')
  setText('chat-7', 'Bună')
  setText('post-reply-4', 'Mulțumesc')
  waiting = 2
  expect(unsentWork()).toEqual({
    handIns: ['Lab 2', null],
    answers: [],
    messages: 2,
    drafts: 2,
    quizzes: [],
  })
})

test('a quiz that is still running is named, though nothing of it waits', () => {
  const quiz = {
    cmid: 9,
    attemptId: 7,
    name: 'Lab test 2',
    page: 0,
    waiting: 0,
    overdue: 'autoSubmit' as const,
    submitBy: null,
    toSubmit: false,
  }
  setRunning({ ...quiz, endsAt: null, timed: false })
  expect(unsentWork().quizzes).toEqual(['Lab test 2'])
  expect(isUnsent(unsentWork())).toBe(false)
  expect(isAnything(unsentWork())).toBe(true)
  notRunning(9)
  expect(isAnything(unsentWork())).toBe(false)
})
