/** Open sign-ups on a course's Up next (the web's rule): open now, not answered, soonest to close first. */
import { expect, test } from 'bun:test'

import { openFor, type Signup } from '../../src/choice/open'

const NOW = Date.parse('2026-12-23T12:00:00Z')
const signup = (cmid: number, more: Partial<Signup> = {}): Signup => ({
  cmid,
  courseId: 7,
  courseName: 'DSA',
  kind: 'choice',
  name: `Slots ${cmid}`,
  opensAt: null,
  closesAt: null,
  state: 'open',
  chosen: [],
  watched: false,
  ...more,
})
const ids = (list: Signup[]) => openFor(list, 7, NOW).map((s) => s.cmid)

test('the soonest to close first, one without an end last', () => {
  expect(
    ids([
      signup(1),
      signup(2, { closesAt: '2026-12-25T12:00:00Z' }),
      signup(3, { closesAt: '2026-12-24T12:00:00Z' }),
    ]),
  ).toEqual([3, 2, 1])
})

test('not one that is answered, closed, of another course, or not open yet', () => {
  expect(
    ids([
      signup(1, { chosen: ['Monday 10:00'] }),
      signup(2, { state: 'closed' }),
      signup(3, { courseId: 8 }),
      signup(4, { state: 'notOpen', opensAt: '2026-12-24T12:00:00Z' }),
    ]),
  ).toEqual([])
})

test("the list's times decide when it is older than they are", () => {
  expect(
    ids([
      signup(1, { state: 'open', closesAt: '2026-12-23T11:00:00Z' }),
      signup(2, { state: 'notOpen', opensAt: '2026-12-23T11:00:00Z' }),
    ]),
  ).toEqual([2])
})
