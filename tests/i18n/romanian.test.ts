/** The Romanian texts, by the web's rules (its `src/i18n/romanian.test.ts`). */
import { expect, test } from 'bun:test'

import ro from '../../src/i18n/ro.json'

interface Texts {
  [key: string]: string | Texts
}
const all = (texts: Texts, path = ''): [string, string][] =>
  Object.entries(texts).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[path + key, value] as [string, string]]
      : all(value, `${path}${key}.`),
  )
/** The keys of the texts that match. */
const having = (pattern: RegExp) =>
  all(ro)
    .filter(([, text]) => pattern.test(text))
    .map(([key]) => key)

test('ș and ț have a comma, not a cedilla', () => {
  expect(having(/[şţŞŢ]/)).toEqual([])
})

// "L-ai blocat pe {{name}}" and "cererea lui {{name}}" are wrong for every woman.
test('nobody is made a man for having a name', () => {
  expect(having(/\blui {{name}}|(\bl-|îl |să-l |-l )[^.]* pe {{name}}/i)).toEqual([])
})

// Nor the student: "Ești conectat", "Nu ești înscris".
test('nor is the student', () => {
  expect(
    having(/\b(ești|erai|ai rămas|rămâi|fii|vei fi) (\S+ )?(conectat|înscris|sigur|marcat)\b/i),
  ).toEqual([])
  expect(having(/\bte-a marcat\b/i)).toEqual([])
})

test('things are on Campus Virtual ("pe"), the same everywhere', () => {
  // Not \b: for JavaScript "î" isn't a letter.
  expect(having(/(^|[^\p{L}])în Campus Virtual/iu)).toEqual([])
})

// 20 and up take "de": "20 de fișiere".
test('"de" stands between a large number and what is counted', () => {
  const nouns =
    'cuvinte|fișiere|caractere|zile|ore|minute|răspunsuri|intrări|mesaje|membri|puncte|activități|locuri|întrebări|pagini|secunde|postări|teme|persoane|rezultate|dispozitive|cursuri'
  const wrong = all(ro).filter(
    ([key, text]) =>
      key.endsWith('_other') &&
      new RegExp(`\\{\\{count\\}\\} (${nouns})(?!\\p{L})`, 'u').test(text),
  )
  expect(wrong).toEqual([])
})
