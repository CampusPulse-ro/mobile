import { describe, expect, test } from 'bun:test'

import { htmlToText, sameWords, wasEdited } from '../../src/activity/html'
import { isPlainHtml, textToHtml, trimLines } from '../../src/html/plain'

describe('typed text', () => {
  const CODE = '    def f(a):\n        if a == b && c < d:  # <br>\n\treturn a  +  b\nok'

  test('comes back as it was typed, code with its indentation', () => {
    const html = textToHtml(trimLines(`\n  \n${CODE}\n\n`))
    expect(html.startsWith('<p>&nbsp;&nbsp;&nbsp;&nbsp;def f(a):</p>')).toBe(true)
    expect(isPlainHtml(html)).toBe(true)
    expect(htmlToText(html)).toBe(CODE.replace('\t', '    '))
  })

  test('and stays so when it is edited again and again', () => {
    const once = textToHtml(CODE)
    expect(textToHtml(htmlToText(once))).toBe(once)
  })
})

describe('an edit without an answer', () => {
  test('the new text, or the old one', () => {
    expect(wasEdited('a == b', 'a = b', 'a == b')).toBe(true)
    expect(wasEdited('a = b', 'a = b', 'a == b')).toBe(false)
    expect(wasEdited('two  words\nhere', 'one', 'two words here')).toBe(true)
  })

  test('neither: Campus Virtual changed some signs of it', () => {
    expect(wasEdited('See you there', 'Not today', 'See you there :)')).toBe(true)
    expect(wasEdited('See you there', 'See you there :(', 'See you there :)')).toBe(null)
    expect(wasEdited('Something else', 'Not today', 'See you there')).toBe(false)
  })

  test('the words alone would take the old text for the new one', () => {
    expect(sameWords('a = b', 'a == b')).toBe(true)
  })
})
