/** A text on a PDF's page: nothing dropped without a word, nothing off the page. */
import fontkit from '@pdf-lib/fontkit'
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import { missingIn, printable, without, wrap } from '../../src/activity/assign/textLayout'

/** Every character ten wide. */
const measure = (text: string) => [...text].length * 10

describe('characters', () => {
  const glyphsOf = (path: string) => {
    const file = readFileSync(new URL(`../../${path}`, import.meta.url))
    return new Set(
      (fontkit as { create(b: Uint8Array): { characterSet: number[] } }).create(file).characterSet,
    )
  }
  const fonts = [
    glyphsOf('assets/fonts/RobotoFlex-Regular.ttf'),
    glyphsOf('node_modules/@expo-google-fonts/roboto-mono/400Regular/RobotoMono_400Regular.ttf'),
  ]

  test('Romanian and what people type in a text are there', () => {
    const typed = 'ăâîșț ĂÂÎȘȚ „citat” «alt» – — … € ° ± × ÷ µ ² ³ ½ §\n\tcod: { a[0] != b; }'
    // The same letters written as a letter and its mark.
    for (const text of [typed, 's\u0326i t\u0326 a\u0306'])
      for (const glyphs of fonts) expect(missingIn(printable(text), glyphs)).toEqual([])
  })

  test('logic and maths are named, each once', () => {
    const text = printable('a ⊕ b ∧ c ⊕ d\u200d')
    for (const glyphs of fonts) {
      expect(missingIn(text, glyphs)).toEqual(['⊕', '∧'])
      expect(without(text, glyphs)).toBe('a  b  c  d')
    }
  })
})

describe('lines', () => {
  test('prose breaks at its words', () => {
    expect(wrap('one two three', 80, measure, { prose: true })).toEqual(['one two', 'three'])
    expect(wrap('', 80, measure, { prose: true })).toEqual([''])
  })

  test('a link longer than the line breaks too, and the text goes on after it', () => {
    const lines = wrap('see https://upt.ro/abcdef now', 80, measure, { prose: true })
    expect(lines).toEqual(['see', 'https://', 'upt.ro/a', 'bcdef', 'now'])
    expect(lines.every((line) => measure(line) <= 80)).toBe(true)
  })

  test('code is cut where the line ends, and keeps every character', () => {
    const line = '    return first + second;'
    const lines = wrap(line, 100, measure, { prose: false })
    expect(lines.join('')).toBe(line)
    expect(lines.every((part) => measure(part) <= 100)).toBe(true)
  })
})
