/**
 * Campus Virtual's HTML as a small tree. The API cleaned it already (HtmlSanitizer: no scripts,
 * handlers, frames or forms), so this only has to understand what teachers write in Moodle's
 * editor, and to forgive what they leave unclosed.
 */
export interface HtmlElement {
  tag: string
  attrs: Record<string, string>
  children: HtmlNode[]
}
export type HtmlNode = string | HtmlElement
export const isElement = (node: HtmlNode): node is HtmlElement => typeof node !== 'string'

const VOID = new Set(['br', 'hr', 'img', 'input', 'col', 'wbr', 'source', 'track', 'embed'])

/** Opening one of these closes the ones on the right that are still open (HTML's optional ends). */
const CLOSES: Record<string, string[]> = {
  li: ['li', 'p'],
  dt: ['dt', 'dd', 'p'],
  dd: ['dt', 'dd', 'p'],
  tr: ['tr', 'td', 'th', 'p'],
  td: ['td', 'th', 'p'],
  th: ['td', 'th', 'p'],
}
const BLOCKS_CLOSING_P = new Set(
  'p div ul ol dl table blockquote pre h1 h2 h3 h4 h5 h6 hr section article figure'.split(' '),
)
/** An implied end never reaches past its own list or table. */
const SCOPES = new Set(['ul', 'ol', 'dl', 'table', 'blockquote'])

/**
 * Deeper than this, an element's content goes into the one around it: nobody writes that, and a view
 * for each level would be more than a phone can draw.
 */
const DEEPEST = 40

const TOKEN = /<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi
const ATTRIBUTE = /([a-z][a-z0-9-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gi

export function parseHtml(html: string): HtmlNode[] {
  const root: HtmlElement = { tag: '', attrs: {}, children: [] }
  const stack = [root]
  const top = () => stack[stack.length - 1]
  const closeImplied = (tags: string[]) => {
    while (stack.length > 1 && !SCOPES.has(top().tag) && tags.includes(top().tag)) stack.pop()
  }
  for (const [token, end, name, rest] of html.matchAll(TOKEN)) {
    if (token.startsWith('<!--')) continue
    if (name === undefined) {
      top().children.push(decodeEntities(token))
      continue
    }
    const tag = name.toLowerCase()
    if (end) {
      // Its own opening, if it is still open; a stray end tag does nothing.
      const at = stack.findLastIndex((el) => el.tag === tag)
      if (at > 0) stack.length = at
      continue
    }
    if (CLOSES[tag]) closeImplied(CLOSES[tag])
    else if (BLOCKS_CLOSING_P.has(tag)) closeImplied(['p'])
    if (stack.length > DEEPEST && !VOID.has(tag)) continue
    const attrs: Record<string, string> = {}
    for (const [, key, double, single, bare] of rest.matchAll(ATTRIBUTE))
      attrs[key.toLowerCase()] = decodeEntities(double ?? single ?? bare ?? '')
    const element: HtmlElement = { tag, attrs, children: [] }
    top().children.push(element)
    if (!VOID.has(tag) && !rest.trimEnd().endsWith('/')) stack.push(element)
  }
  return root.children
}

const NAMED: Record<string, string> = {
  nbsp: '\u00a0',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  amp: '&',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  laquo: '«',
  raquo: '»',
  bull: '•',
  middot: '·',
  deg: '°',
  plusmn: '±',
  times: '×',
  divide: '÷',
  minus: '−',
  le: '≤',
  ge: '≥',
  ne: '≠',
  asymp: '≈',
  infin: '∞',
  rarr: '→',
  larr: '←',
  rArr: '⇒',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  sect: '§',
  shy: '\u00ad',
  zwnj: '\u200c',
  ensp: '\u2002',
  emsp: '\u2003',
  thinsp: '\u2009',
}

/** Character references as their characters; one that means nothing stays as it is written. */
export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z][a-z0-9]*));/gi, (all, dec, hex, name) => {
    if (name) return NAMED[name] ?? all
    const code = dec ? Number(dec) : parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
  })
}
