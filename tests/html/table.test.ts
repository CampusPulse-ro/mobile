/** Tables with merged cells: what stands under a heading is what belongs there. */
import { expect, test } from 'bun:test'

import { isElement, parseHtml, type HtmlNode } from '../../src/html/parse'
import { rowsOfTable } from '../../src/html/table'

const textOf = (nodes: HtmlNode[]): string =>
  nodes.map((node) => (typeof node === 'string' ? node : textOf(node.children))).join('')
/** Each row as its columns: a cell's text in every column it takes, "^" under one from above. */
function drawn(html: string) {
  const table = parseHtml(html).find(isElement)!
  return rowsOfTable(table).rows.map((row) =>
    row
      .flatMap(({ cell, span, merged }) =>
        Array.from({ length: span }, () => (cell ? textOf(cell.children) : merged ? '^' : '-')),
      )
      .join(' '),
  )
}
const table = (...rows: string[]) =>
  `<table>${rows.map((row) => `<tr>${row}</tr>`).join('')}</table>`

test('a table without merged cells is as it was', () => {
  expect(drawn(table('<th>a</th><th>b</th>', '<td>1</td><td>2</td>'))).toEqual(['a b', '1 2'])
})

test('a series over its students: the marks stay under their heading', () => {
  expect(
    drawn(
      table(
        '<th>S</th><th>Name</th><th>Mark</th>',
        '<td rowspan="3">A</td><td>Ana</td><td>9</td>',
        '<td>Dan</td><td>7</td>',
        '<td>Ion</td><td>8</td>',
        '<td>B</td><td>Eva</td><td>10</td>',
      ),
    ),
  ).toEqual(['S Name Mark', 'A Ana 9', '^ Dan 7', '^ Ion 8', 'B Eva 10'])
})

test('both spans at once, in the middle and at the end', () => {
  expect(
    drawn(
      table(
        '<th rowspan="2">Day</th><th colspan="2">Week</th><th rowspan="2">Room</th>',
        '<th>odd</th><th>even</th>',
        '<td>Mo</td><td colspan="2" rowspan="2">lab</td><td>B1</td>',
        '<td>Tu</td><td>B2</td>',
        '<td>We</td><td>x</td><td>y</td><td rowspan="0">B3</td>',
        '<td>Th</td><td>z</td>',
      ),
    ),
  ).toEqual([
    'Day Week Week Room',
    '^ odd even ^',
    'Mo lab lab B1',
    'Tu ^ ^ B2',
    'We x y B3',
    'Th z - ^',
  ])
})

test('a merged cell ends with its section, and a short row is filled up', () => {
  const html =
    '<table><thead><tr><th rowspan="9">h</th><th>i</th></tr></thead>' +
    '<tbody><tr><td>1</td></tr><tr><td>2</td><td>3</td></tr></tbody></table>'
  expect(drawn(html)).toEqual(['h i', '1 -', '2 3'])
})

test('a cell is never wider than the room beside one from above', () => {
  expect(
    drawn(table('<td>a</td><td rowspan="2">b</td>', '<td colspan="5">c</td><td>d</td>')),
  ).toEqual(['a b -', 'c ^ d'])
})

test('eighty rows merged, and a number no table has', () => {
  const rows = drawn(
    table(
      '<td rowspan="4294967295">A</td><td>0</td>',
      ...Array.from({ length: 80 }, (_, i) => `<td>${i + 1}</td>`),
    ),
  )
  expect(rows.length).toBe(81)
  expect(rows[80]).toBe('^ 80')
})
