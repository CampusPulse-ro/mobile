/** Content that asks for more than a screen can draw. */
import { expect, test } from 'bun:test'

import { moodleText } from '../../src/activity/html'
import { parseHtml, type HtmlNode } from '../../src/html/parse'
import { pictureHeight, spanOf } from '../../src/html/sizes'

test('a cell spans what it says, and never more than fits', () => {
  expect(['1', '3', undefined, '', '0', '-2', 'x', '2.7'].map(spanOf)).toEqual([
    1, 3, 1, 1, 1, 1, 1, 2,
  ])
  expect(['51', '4294967295', '1e308', 'Infinity'].map(spanOf)).toEqual([50, 50, 50, 50])
})

test('a picture keeps its shape, up to a height', () => {
  expect(pictureHeight(300, { width: 600, height: 400 })).toBe(200)
  expect(pictureHeight(1, { width: 1, height: 1e12 })).toBe(4000)
})

const depthOf = (nodes: HtmlNode[]): number =>
  Math.max(0, ...nodes.map((node) => (typeof node === 'string' ? 0 : 1 + depthOf(node.children))))
const countOf = (nodes: HtmlNode[]): number =>
  nodes.reduce((n, node) => n + (typeof node === 'string' ? 0 : 1 + countOf(node.children)), 0)
const textOf = (nodes: HtmlNode[]): string =>
  nodes.map((node) => (typeof node === 'string' ? node : textOf(node.children))).join('')

test('content nested without end is drawn flat from some depth on, and none of it is lost', () => {
  const deep = `${'<div>x'.repeat(50_000)}<b>last</b>${'</div>'.repeat(50_000)}<p>after</p>`
  const nodes = parseHtml(deep)
  expect(depthOf(nodes) <= 45).toBe(true)
  // Nor as thousands of empty blocks beside it.
  expect(countOf(nodes) < 50).toBe(true)
  const text = textOf(nodes)
  expect(text.length).toBe(50_000 + 'last'.length + 'after'.length)
  expect(text.endsWith('lastafter')).toBe(true)
})

test('what teachers write is as deep as before', () => {
  const list = `${'<ul><li>'.repeat(8)}x${'</li></ul>'.repeat(8)}`
  expect(depthOf(parseHtml(`<div><table><tr><td>${list}</td></tr></table></div>`))).toBe(20)
})

test('a character that has no number stays as it is written', () => {
  expect(moodleText('a &#259; b &#9999999999; c')).toBe('a ă b &#9999999999; c')
})
