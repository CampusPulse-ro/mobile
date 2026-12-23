/** Whether a questionnaire's or a feedback's answers arrived, by what Campus Virtual shows. */
import { expect, test } from 'bun:test'

import { feedbackArrived, questionnaireArrived, type Latest } from '../../src/forms/arrived'

const latest = (status: 'begun' | 'sent' | 'unknown', id: number | null, at = '10:00'): Latest => ({
  status,
  id,
  at: `2026-12-23T${at}:00Z`,
})

test('a questionnaire that is sent now and was begun before', () => {
  expect(questionnaireArrived(latest('begun', 7), latest('sent', 7))).toBe(true)
  expect(questionnaireArrived(null, latest('sent', null))).toBe(true)
})

test('still begun, also when it closed since, or nothing at all: not sent', () => {
  expect(questionnaireArrived(latest('begun', 7), latest('begun', 7, '10:05'))).toBe(false)
  expect(questionnaireArrived(null, null)).toBe(false)
})

test('answered again: another one, not the one from before', () => {
  expect(questionnaireArrived(latest('sent', 7), latest('sent', 7))).toBe(false)
  expect(questionnaireArrived(latest('sent', 7), latest('sent', 9))).toBe(true)
  // Ones that Campus Virtual gives no id for.
  expect(questionnaireArrived(latest('sent', null), latest('sent', null))).toBe(false)
  expect(questionnaireArrived(latest('sent', null), latest('sent', null, '10:05'))).toBe(true)
  expect(questionnaireArrived(latest('sent', null), latest('sent', 9))).toBeNull()
})

test("Campus Virtual doesn't tell", () => {
  expect(questionnaireArrived(latest('begun', 7), latest('unknown', 7))).toBeNull()
})

test('a feedback says whether it was submitted, and when', () => {
  const never = { submitted: false, submittedAt: null }
  const first = { submitted: true, submittedAt: '2026-12-23T10:00:00Z' }
  const second = { submitted: true, submittedAt: '2026-12-23T11:00:00Z' }
  const hidden = { submitted: true, submittedAt: null }
  expect(feedbackArrived(never, never)).toBe(false)
  expect(feedbackArrived(never, first)).toBe(true)
  expect(feedbackArrived(never, hidden)).toBe(true)
  expect(feedbackArrived(first, first)).toBe(false)
  expect(feedbackArrived(first, second)).toBe(true)
  // Anonymous: no time, so a second one doesn't show.
  expect(feedbackArrived(hidden, hidden)).toBeNull()
})
