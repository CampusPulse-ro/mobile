/** Where an inbox item or a push leads. */
import { expect, mock, test } from 'bun:test'

mock.module('@/config', () => ({ campusVirtualUrl: 'https://cv.upt.ro' }))
mock.module('expo-router', () => ({ useRouter: () => null }))
mock.module('@/files/open', () => ({ useOpenFile: () => () => undefined }))
// `AppState` for the files after this one: they get the names the first stand-in has.
mock.module('react-native', () => ({ Linking: {}, AppState: {} }))
mock.module('@/components/openLink', () => ({ openLink: () => undefined }))
const { destinationOf } = await import('../../src/notifications/targets')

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
  for (const target of ['subjects', 'something:new:3', 'conversation:x', '', null])
    expect(destinationOf(target)).toBe(null)
})
