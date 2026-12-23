/** Whether there is anything to show in this HTML: text, or a picture or recording. */
export const hasContent = (html: string) =>
  /<(img|video|audio)/i.test(html) || htmlToText(html) !== ''

/** Whether plain text would lose something: a picture (a formula is one), a table. */
export const hasPicture = (html: string) => /<(img|table|video|audio)/i.test(html)

/**
 * Campus Virtual's HTML (as the API cleaned it) as plain text, for what isn't shown as HTML (a post
 * being edited, a line about it; `HtmlContent` shows the rest): one line per paragraph, break or
 * list item, entities decoded.
 */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      // The source's own line ends mean nothing, except in <pre>.
      .replace(
        /(<pre[\s\S]*?<\/pre>)|(<br\s*\/?>|<\/?(?:p|div|li|ul|ol)[^>]*>)\s*\n\s*/gi,
        (all, pre, tag) => pre ?? tag,
      )
      .replace(/(<pre[\s\S]*?<\/pre>)|\s*\n\s*/gi, (all, pre) => pre ?? ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<\/(p|div|li|h[1-6]|tr|blockquote|pre)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      // Spaces before the text aren't shown; those kept as &nbsp; are (code's indentation).
      .replace(/^[ \t\n]+/, ''),
  )
    .replace(/[ \t\u00a0]+\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')
    .trimEnd()
}

/**
 * Whether two texts say the same, whatever Moodle did to one's spaces, entities and smileys: is what
 * was sent there, after no answer came?
 */
export function sameWords(a: string, b: string): boolean {
  const words = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase()
  return a.trim() === b.trim() || (words(a) !== '' && words(a) === words(b))
}

/** Whether two texts are the same but for their spaces and line ends. */
export function sameText(a: string, b: string): boolean {
  const even = (text: string) => text.replace(/\s+/g, ' ').trim()
  return even(a) === even(b)
}

/**
 * After an edit without an answer: was it made? `then` is what the post says now. Null when it can't
 * be told: neither text, but Campus Virtual changes some signs (a smiley), and the words are the same
 * in both.
 */
export function wasEdited(then: string, from: string, to: string): boolean | null {
  if (sameText(then, to)) return true
  if (sameText(then, from)) return false
  return sameWords(from, to) ? null : sameWords(then, to)
}

/**
 * Whether two texts say the same, whatever Moodle did to one's spaces, entities and smileys: is what
 * was sent there, after no answer came?
 */
export function sameWords(a: string, b: string): boolean {
  const words = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase()
  return a.trim() === b.trim() || (words(a) !== '' && words(a) === words(b))
}

/** Whether two texts are the same but for their spaces and line ends. */
export function sameText(a: string, b: string): boolean {
  const even = (text: string) => text.replace(/\s+/g, ' ').trim()
  return even(a) === even(b)
}

/** A Moodle string or warning (HTML, sometimes escaped twice) as one line of plain text. */
export function moodleText(value: string): string {
  let text = value
  for (let i = 0; i < 2 && /&(lt|gt|amp|quot|#\d+);/.test(text); i++) text = decodeEntities(text)
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}
