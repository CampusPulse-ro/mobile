/** Which addresses leave the app, and how. */
import { expect, test } from 'bun:test'

import { isContactAddress, isWebAddress } from '../../src/components/address'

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
