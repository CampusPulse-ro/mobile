import { isElement, type HtmlElement, type HtmlNode } from './parse'
import { spanOf } from './sizes'

/**
 * A place in a row, `span` columns wide: a cell, or none (`cell: null`) where one from the rows above
 * reaches down (`merged`) or the row has fewer cells than the table has columns.
 */
export interface Slot {
  cell: HtmlElement | null
  span: number
  merged: boolean
}

/** The rows of a table, by its sections: a merged cell doesn't reach from one into the next. */
function sectionsOf(nodes: HtmlNode[]): HtmlElement[][] {
  const sections: HtmlElement[][] = []
  /** Rows straight in the table, one after the other, are a section too. */
  let loose: HtmlElement[] | null = null
  for (const node of nodes) {
    if (!isElement(node)) continue
    if (node.tag === 'tr') {
      if (!loose) sections.push((loose = []))
      loose.push(node)
    } else if (['thead', 'tbody', 'tfoot'].includes(node.tag)) {
      loose = null
      sections.push(...sectionsOf(node.children))
    }
  }
  return sections
}

/** How many rows a cell takes: 0 means all that are left. */
function rowsOf(rowspan: string | undefined, left: number): number {
  const rows = Math.floor(Number(rowspan ?? 1))
  return rows === 0 ? left : Math.min(left, rows > 0 ? rows : 1)
}

/** Every row of a table as places that together fill all its columns, so that columns line up. */
export function rowsOfTable(table: HtmlElement): { rows: Slot[][]; columns: number } {
  const rows: Slot[][] = []
  let columns = 0
  for (const section of sectionsOf(table.children)) {
    /** Cells from the rows above, by the column they begin in, and how many more rows they take. */
    let above = new Map<number, { span: number; left: number }>()
    section.forEach((row, r) => {
      const slots: Slot[] = []
      const below: typeof above = new Map()
      let at = 0
      const reachDown = () => {
        for (let cell = above.get(at); cell; cell = above.get(at)) {
          slots.push({ cell: null, span: cell.span, merged: true })
          if (cell.left > 1) below.set(at, { span: cell.span, left: cell.left - 1 })
          at += cell.span
        }
      }
      for (const cell of row.children) {
        if (!isElement(cell) || (cell.tag !== 'td' && cell.tag !== 'th')) continue
        reachDown()
        // No wider than the room up to the next cell from above.
        const next = Math.min(...[...above.keys()].filter((column) => column > at))
        const span = Math.min(spanOf(cell.attrs.colspan), next - at)
        const down = rowsOf(cell.attrs.rowspan, section.length - r)
        slots.push({ cell, span, merged: false })
        if (down > 1) below.set(at, { span, left: down - 1 })
        at += span
      }
      // What reaches down further right, and the places before it that this row leaves empty.
      for (const column of [...above.keys()].filter((c) => c >= at).sort((a, b) => a - b)) {
        if (column > at) slots.push({ cell: null, span: column - at, merged: false })
        at = Math.max(at, column)
        reachDown()
      }
      columns = Math.max(columns, at)
      rows.push(slots)
      above = below
    })
  }
  for (const slots of rows) {
    const empty = columns - slots.reduce((n, slot) => n + slot.span, 0)
    if (empty > 0) slots.push({ cell: null, span: empty, merged: false })
  }
  return { rows, columns }
}
