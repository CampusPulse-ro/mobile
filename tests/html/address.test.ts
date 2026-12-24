/** Which addresses leave the app, and how. */
import { expect, test } from 'bun:test'

import { isContactAddress, isUnder, isWebAddress } from '../../src/components/address'

test('web pages, however they are written', () => {
  for (const url of ['https://example.org', 'http://example.org/a?b#c', 'HTTPS://EXAMPLE.ORG'])
    expect(isWebAddress(url)).toBe(true)
})

test('nothing else', () => {
  for (const url of [
    'file:///C:/Users/teacher/plan.docx',
    'campuspulse://profile',
    'intent://x#Intent;end',
    'content://x/y',
    'javascript:void(0)',
    'data:text/html,x',
    ' https://example.org',
    'https://',
    'www.example.org',
    '',
  ])
    expect([url, isWebAddress(url), isContactAddress(url)]).toEqual([url, false, false])
})

test('mail and phone go to their own apps', () => {
  expect(isContactAddress('mailto:teacher@example.org')).toBe(true)
  expect(isContactAddress('tel:+40256123456')).toBe(true)
  expect(isWebAddress('mailto:teacher@example.org')).toBe(false)
})

test("Campus Virtual's own addresses, and none that only look like one", () => {
  const site = 'https://cv.upt.ro'
  for (const url of ['https://cv.upt.ro/mod/page/view.php?id=5', 'HTTPS://CV.UPT.RO/'])
    expect([url, isUnder(url, site), isUnder(url, `${site}/`)]).toEqual([url, true, true])
  for (const url of [
    'https://cv.upt.ro.example.org/login',
    'https://cv.upt.ro@example.org/',
    'https://cv.upt.ro:8443/x',
    'http://cv.upt.ro/x',
    'https://example.org/?https://cv.upt.ro/',
    'https://cv.upt.ro',
  ])
    expect([url, isUnder(url, site)]).toEqual([url, false])
})
