/** Text on a PDF's page: what the font can't draw, and lines that fit. */

/** The text as a PDF can take it: no control characters, tabs as four spaces, letters whole. */
export function printable(text: string): string {
  return (
    text
      .replace(/\r\n?/g, '\n')
      .replace(/\t/g, '    ')
      .replace(/\u00a0/g, ' ')
      // Marks with nothing to draw: joiners, a file's first mark, how an emoji looks.
      .replace(/\u200b|\u200c|\u200d|\u2060|\ufeff|\ufe0e|\ufe0f/g, '')
      // eslint-disable-next-line no-control-regex -- removing control characters is the point
      .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
      .normalize('NFC')
  )
}

const draws = (glyphs: ReadonlySet<number>, char: string) =>
  char === ' ' || char === '\n' || glyphs.has(char.codePointAt(0) ?? 0)

/** The characters the font has no glyph for, each once, in the order they come. */
export const missingIn = (text: string, glyphs: ReadonlySet<number>): string[] => [
  ...new Set([...text].filter((char) => !draws(glyphs, char))),
]

export const without = (text: string, glyphs: ReadonlySet<number>): string =>
  [...text].filter((char) => draws(glyphs, char)).join('')

/** A run too wide for a line, in pieces that fit (code, a long link). */
function pieces(run: string, width: number, measure: (text: string) => number): string[] {
  const out: string[] = []
  let rest = [...run]
  while (measure(rest.join('')) > width) {
    let cut = Math.max(1, Math.floor((rest.length * width) / measure(rest.join(''))))
    while (cut > 1 && measure(rest.slice(0, cut).join('')) > width) cut--
    while (cut < rest.length - 1 && measure(rest.slice(0, cut + 1).join('')) <= width) cut++
    out.push(rest.slice(0, cut).join(''))
    rest = rest.slice(cut)
  }
  out.push(rest.join(''))
  return out
}

/** One line of the file as lines of the page: code cut where it ends, prose at its words. */
export function wrap(
  line: string,
  width: number,
  measure: (text: string) => number,
  { prose }: { prose: boolean },
): string[] {
  if (!prose) return pieces(line, width, measure)
  const out: string[] = []
  let current = ''
  for (const word of line.split(/(\s+)/)) {
    const next = current + word
    if (measure(next.trimEnd()) <= width) {
      current = next
      continue
    }
    if (current.trim()) out.push(current.trimEnd())
    const parts = pieces(word.trimStart(), width, measure)
    out.push(...parts.slice(0, -1))
    current = parts[parts.length - 1]
  }
  out.push(current)
  return out
}
