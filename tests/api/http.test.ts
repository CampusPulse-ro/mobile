import { expect, test } from 'bun:test'

import { timeoutFor } from '../../src/api/http'

const at = (method: string, path: string) =>
  timeoutFor({ method, url: `https://api.test/me/campus-virtual/${path}` })

test('a save with files gets minutes, on a slow connection', () => {
  expect(at('PUT', 'assignments/5/submission')).toBe(5 * 60_000)
  expect(at('PUT', 'quizzes/5/attempts/7/attachments/3')).toBe(5 * 60_000)
  expect(at('PUT', 'quizzes/5/attempts/7/answers')).toBe(45_000)
  expect(at('GET', 'quizzes/5/attempts/7')).toBeLessThan(45_000)
})
