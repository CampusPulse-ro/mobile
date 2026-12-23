import { parseHtml, type HtmlElement, type HtmlNode } from './parse'

const PLAIN = new Set(['p', 'br', 'div', 'span'])

/** An attribute that changes nothing the reader sees. */
function harmless(name: string, value: string): boolean {
  const said = value.trim().toLowerCase()
  if (name === 'dir') return said !== 'rtl'
  // Moodle's own wrapper around a post written as plain text.
  if (name === 'class') return said === '' || said === 'text_to_html'
  // Its editor writes this on every paragraph.
  if (name === 'style') return /^(text-align:\s*(left|start)\s*;?\s*)?$/.test(said)
  return name === 'id' || name === 'lang'
}

const textOf = (nodes: HtmlNode[]): string =>
  nodes.map((node) => (typeof node === 'string' ? node : textOf(node.children))).join('')

/** An address Campus Virtual made a link of: written as text, it becomes one again. */
function isBareLink({ tag, attrs, children }: HtmlElement): boolean {
  const bare = (url: string) =>
    url
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/$/, '')
  return (
    tag === 'a' &&
    children.every((child) => typeof child === 'string') &&
    bare(textOf(children)) === bare(attrs.href ?? '')
  )
}

/**
 * Whether a text is only paragraphs and line breaks, so that editing it as plain text loses nothing.
 * Anything not known to be harmless counts as formatting.
 */
export function isPlainHtml(html: string): boolean {
  const plain = (nodes: HtmlNode[]): boolean =>
    nodes.every(
      (node) =>
        typeof node === 'string' ||
        isBareLink(node) ||
        (PLAIN.has(node.tag) &&
          Object.entries(node.attrs).every(([name, value]) => harmless(name, value)) &&
          plain(node.children)),
    )
  return plain(parseHtml(html))
}

/**
 * Typed text as the paragraphs it is. The API takes plain text too, but reads one that has a tag in
 * it as HTML: "use <br>" or "a vector<i>" in a programming course would lose those words.
 */
export const textToHtml = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
    .map((line) => `<p>${line}</p>`)
    .join('')
