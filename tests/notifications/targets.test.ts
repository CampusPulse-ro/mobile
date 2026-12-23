/** Where an inbox item or a push leads. */
import { expect, mock, test } from 'bun:test'

mock.module('@/config', () => ({ campusVirtualUrl: 'https://cv.upt.ro' }))
mock.module('expo-router', () => ({ useRouter: () => null }))
mock.module('@/files/open', () => ({ useOpenFile: () => () => undefined }))
mock.module('@/components/openLink', () => ({ openLink: () => undefined }))
// `AppState` for the files after this one: they get the names the first stand-in has.
mock.module('react-native', () => ({ Linking: {}, AppState: {} }))
/** What the app read before, and what the API says now. */
let known: object | undefined
let now: object | undefined
let reads = 0
mock.module('@/timetable/api', () => ({
  knownSettings: () => known,
  fetchSettings: async () => {
    reads++
    if (!now) throw new TypeError('Network request failed')
    return now
  },
}))
const { destinationOf, stepNow } = await import('../../src/notifications/targets')

test('what the app has opens in the app', () => {
  expect(destinationOf('conversation:7')).toEqual({
    href: { pathname: '/conversation/[id]', params: { id: '7' } },
  })
  expect(destinationOf('https://cv.upt.ro/mod/quiz/view.php?id=12')).toEqual({
    href: { pathname: '/activity/[cmid]', params: { cmid: '12' } },
  })
})

test('an access that has ended leads to connecting again', () => {
  expect(destinationOf('connect')).toEqual({
    href: { pathname: '/profile', params: { at: 'campusVirtual' } },
  })
})

test("what this version doesn't know leads nowhere, and a push then opens the inbox", () => {
  for (const target of ['something', 'something:new:3', 'conversation:x', '', null])
    expect(destinationOf(target)).toBe(null)
})

test("a semester's group or subjects lead to the step of the semester that needs it", async () => {
  expect(destinationOf('subjects')).toEqual({ step: 'subjects' })
  known = { chooseSubjects: true }
  expect(await stepNow('subjects')).toEqual({
    pathname: '/setup/subjects',
    params: { alone: '1' },
  })
  expect(reads).toBe(0)
})

test("settings read before the coming semester's timetable was there are read again", async () => {
  known = {}
  now = { nextSemester: { semesterId: 's2', number: 2, pickGroupAgain: true } }
  expect(await stepNow('group')).toEqual({ pathname: '/setup', params: { semester: 's2' } })
  // Offline, or settled since: this semester's step.
  now = undefined
  expect(await stepNow('group')).toEqual({ pathname: '/setup', params: {} })
  expect(reads).toBe(2)
})
