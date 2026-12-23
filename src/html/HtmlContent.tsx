import { Image } from 'expo-image'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'

import { Button } from '@/components/Button'
import { useSecure } from '@/components/secure'
import { Text } from '@/components/Text'
import { useFileLinks } from '@/files/links'
import { useOpenFile } from '@/files/open'
import { color, radius, space, type } from '@/theme'

import { fileIdIn, targetOf, useOpenTarget, type LinkTarget } from './links'
import { parseHtml, type HtmlElement, type HtmlNode } from './parse'
import { pictureHeight, spanOf } from './sizes'

/** What starts a block of its own; everything else runs along in a paragraph. */
const BLOCKS = new Set(
  (
    'address article aside blockquote center dd details div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 ' +
    'h6 header hr img li main nav ol p pre section summary table ul video audio'
  ).split(' '),
)
const HEADINGS: Record<string, TextStyle> = {
  h1: type.titleL,
  h2: type.titleL,
  h3: type.titleM,
  h4: type.titleM,
  h5: type.titleS,
  h6: type.titleS,
}

const isElement = (node: HtmlNode): node is HtmlElement => typeof node !== 'string'
const holdsBlock = (node: HtmlNode): boolean =>
  isElement(node) && (BLOCKS.has(node.tag) || node.children.some(holdsBlock))

/** A web address in plain text, without the full stop or bracket that ends its sentence. */
const ADDRESS = /(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]}'’”])/i

/** A stretch of text that looks the same throughout. */
interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  code?: boolean
  small?: boolean
  link?: LinkTarget
  /** A blank to fill in, by its id (`gaps`). */
  gap?: string
}

/** A blank in the text of a quiz question: what is in it now, and what a tap does. */
export interface GapText {
  /** What the student put in it; without it, its number (null when it is the only one). */
  value: string | null
  number: number | null
  correct: boolean | null
  onPress: () => void
}

/**
 * Inline nodes as runs, with HTML's white space: any stretch of it is one space, none at the start
 * or the end of a line.
 */
function runsOf(nodes: HtmlNode[]): Run[] {
  const runs: Run[] = []
  let atStart = true
  const walk = (node: HtmlNode, style: Omit<Run, 'text'>) => {
    if (!isElement(node)) {
      let text = node.replace(/[ \t\r\n\f]+/g, ' ')
      if (atStart) text = text.replace(/^ /, '')
      if (!text) return
      atStart = text.endsWith(' ')
      if (style.link) runs.push({ ...style, text })
      // A web address written as text is a link too, as on Campus Virtual.
      else
        for (const [i, part] of text.split(ADDRESS).entries())
          if (part)
            runs.push({
              ...style,
              text: part,
              link: i % 2 === 1 ? (targetOf(part) ?? undefined) : undefined,
            })
      return
    }
    const gap = node.attrs['data-cp-gap']
    if (gap) {
      atStart = false
      runs.push({ ...style, text: '', gap })
      return
    }
    const next = { ...style }
    switch (node.tag) {
      case 'br': {
        const last = runs[runs.length - 1]
        if (last) last.text = last.text.replace(/ $/, '')
        runs.push({ ...style, text: '\n' })
        atStart = true
        return
      }
      case 'b':
      case 'strong':
        next.bold = true
        break
      case 'i':
      case 'em':
      case 'cite':
      case 'var':
        next.italic = true
        break
      case 'u':
      case 'ins':
        next.underline = true
        break
      case 's':
      case 'del':
      case 'strike':
        next.strike = true
        break
      case 'code':
      case 'kbd':
      case 'samp':
      case 'tt':
        next.code = true
        break
      case 'sub':
      case 'sup': {
        // Android's text has no raised or lowered letters: Unicode's, when it has them all.
        const words = textOf(node.children).trim()
        const shifted = shift(words, node.tag)
        if (shifted) {
          atStart = false
          runs.push({ ...style, text: shifted })
          return
        }
        next.small = true
        break
      }
      case 'small':
        next.small = true
        break
      case 'a':
        next.link = targetOf(node.attrs.href ?? '') ?? undefined
        break
    }
    for (const child of node.children) walk(child, next)
  }
  for (const node of nodes) walk(node, {})
  while (runs.length > 0) {
    const last = runs[runs.length - 1]
    if (last.gap) break
    last.text = last.text.replace(/[ \n]+$/, '')
    if (last.text) break
    runs.pop()
  }
  return runs
}

const SHIFTED = {
  sup: ['0123456789+-−=()ni', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁼⁽⁾ⁿⁱ'],
  sub: ['0123456789+-−=()aeox', '₀₁₂₃₄₅₆₇₈₉₊₋₋₌₍₎ₐₑₒₓ'],
}
/** "2" as "²" or "₂"; null when a character has no such form. */
function shift(text: string, tag: 'sub' | 'sup'): string | null {
  const [from, to] = SHIFTED[tag]
  const known = text !== '' && [...text].every((c) => from.includes(c))
  return known ? [...text].map((c) => to[from.indexOf(c)]).join('') : null
}

const textOf = (nodes: HtmlNode[]): string =>
  nodes.map((node) => (isElement(node) ? textOf(node.children) : node)).join('')

/** The files whose pictures this HTML shows. */
function pictures(nodes: HtmlNode[]): string[] {
  return nodes.flatMap((node) => {
    if (!isElement(node)) return []
    const id = node.tag === 'img' ? fileIdIn(node.attrs.src) : null
    return id ? [id] : pictures(node.children)
  })
}

interface Context {
  links: ReadonlyMap<string, string>
  base: StyleProp<TextStyle>
  courseId?: number | null
  onLink: (target: LinkTarget, text: string) => void
  gaps?: ReadonlyMap<string, GapText>
  selectable: boolean
}

/**
 * Campus Virtual's HTML, as the API sanitised it, in our type (the web's `HtmlContent`): text with
 * its emphasis, headings, lists, quotes, code, tables that scroll sideways, and pictures, which open
 * in the image viewer. A link opens in the app when the app has what it leads to (a file, an
 * activity, a discussion, a course), else in the browser. Longer than `lines` lines, it folds
 * behind More; `null` shows it all.
 */
export function HtmlContent({
  html,
  lines = 6,
  textStyle = type.bodyL,
  courseId,
  style,
  gaps,
}: {
  html: string
  lines?: number | null
  textStyle?: TextStyle
  courseId?: number | null
  style?: StyleProp<ViewStyle>
  /** The blanks in a quiz question's text, by id. */
  gaps?: ReadonlyMap<string, GapText>
}) {
  const { t } = useTranslation()
  const secure = useSecure()
  const nodes = useMemo(() => parseHtml(html), [html])
  const links = useFileLinks(useMemo(() => pictures(nodes), [nodes]))
  const open = useOpenTarget()
  const [height, setHeight] = useState(0)
  const [whole, setWhole] = useState(false)
  const fold = lines === null ? Infinity : lines * (textStyle.lineHeight ?? 24)
  // A little over isn't worth a More.
  const long = height > fold + 32
  const context: Context = {
    links,
    base: [textStyle, styles.ink],
    courseId,
    onLink: (target, text) => open(target, text, courseId),
    gaps,
    selectable: !secure,
  }
  return (
    <View style={style}>
      <View style={long && !whole ? { maxHeight: fold, overflow: 'hidden' } : undefined}>
        <View
          style={lines === null ? undefined : styles.measured}
          onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        >
          <Blocks nodes={nodes} context={context} />
        </View>
      </View>
      {long ? (
        <View style={styles.more}>
          <Button
            label={whole ? t('activity.less') : t('activity.more')}
            variant="text"
            size="sm"
            onPress={() => setWhole(!whole)}
          />
        </View>
      ) : null}
    </View>
  )
}

/** Blocks under each other; the inline nodes between them as paragraphs. */
function Blocks({ nodes, context }: { nodes: HtmlNode[]; context: Context }) {
  const out: ReactNode[] = []
  let line: HtmlNode[] = []
  const flush = () => {
    const runs = runsOf(line)
    line = []
    if (runs.length > 0) out.push(<Paragraph key={out.length} runs={runs} context={context} />)
  }
  for (const node of nodes) {
    if (!holdsBlock(node)) {
      line.push(node)
      continue
    }
    flush()
    out.push(<Block key={out.length} element={node as HtmlElement} context={context} />)
  }
  flush()
  return <View style={styles.blocks}>{out}</View>
}

function Paragraph({
  runs,
  context,
  style,
  header = false,
}: {
  runs: Run[]
  context: Context
  style?: StyleProp<TextStyle>
  header?: boolean
}) {
  return (
    <Text
      style={[context.base, style, runs.some((run) => run.gap) && styles.withGaps]}
      selectable={context.selectable}
      accessibilityRole={header ? 'header' : undefined}
    >
      {runs.map((run, i) => {
        const { link } = run
        const gap = run.gap ? context.gaps?.get(run.gap) : undefined
        if (gap)
          return (
            <Text
              key={i}
              style={[
                styles.gap,
                gap.value ? styles.gapFilled : null,
                gap.correct !== null && { color: gap.correct ? color.success : color.error },
              ]}
              onPress={gap.onPress}
              suppressHighlighting
            >
              {`\u00a0${gap.value ?? `\u00a0${gap.number ?? '…'}\u00a0`}\u00a0`}
            </Text>
          )
        return (
          <Text
            key={i}
            style={[
              run.bold && styles.bold,
              run.italic && styles.italic,
              run.small && styles.small,
              run.code && styles.code,
              (run.underline || run.strike) && {
                textDecorationLine: run.strike ? 'line-through' : 'underline',
              },
              link && styles.link,
            ]}
            accessibilityRole={link ? 'link' : undefined}
            onPress={link ? () => context.onLink(link, run.text) : undefined}
          >
            {run.text}
          </Text>
        )
      })}
    </Text>
  )
}

function Block({ element, context }: { element: HtmlElement; context: Context }): ReactNode {
  const { tag, attrs, children } = element
  const heading = HEADINGS[tag]
  if (heading && !children.some(holdsBlock))
    return <Paragraph runs={runsOf(children)} context={context} style={heading} header />
  switch (tag) {
    case 'hr':
      return <View style={styles.rule} />
    case 'img':
      return <Picture element={element} context={context} />
    case 'video':
    case 'audio':
      return <Media element={element} context={context} />
    case 'ul':
    case 'ol':
      return <ListBlock element={element} context={context} />
    case 'dt':
      return <Paragraph runs={runsOf(children)} context={context} style={styles.bold} />
    case 'dd':
      return (
        <View style={styles.indent}>
          <Blocks nodes={children} context={context} />
        </View>
      )
    case 'blockquote':
      return (
        <View style={styles.quote}>
          <Blocks nodes={children} context={context} />
        </View>
      )
    case 'pre':
      return (
        <ScrollView horizontal style={styles.pre} contentContainerStyle={styles.preInner}>
          <Text style={[context.base, styles.code]} selectable={context.selectable}>
            {textOf(children).replace(/^\n|\s+$/g, '')}
          </Text>
        </ScrollView>
      )
    case 'table':
      return <TableBlock element={element} context={context} />
    case 'a': {
      // A link around a picture or a block: the picture is what it leads to, the text its link.
      const target = targetOf(attrs.href ?? '')
      const content = <Blocks nodes={children} context={context} />
      return target && !pictures(children).length ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => context.onLink(target, textOf(children))}
        >
          {content}
        </Pressable>
      ) : (
        content
      )
    }
    default:
      return <Blocks nodes={children} context={context} />
  }
}

function ListBlock({ element, context }: { element: HtmlElement; context: Context }) {
  const start = Number(element.attrs.start) || 1
  const items = element.children.filter(
    (node): node is HtmlElement => isElement(node) && node.tag === 'li',
  )
  return (
    <View style={styles.list}>
      {items.map((item, i) => (
        <View key={i} style={styles.item}>
          <Text style={[context.base, styles.marker]}>
            {element.tag === 'ol' ? `${start + i}.` : '•'}
          </Text>
          <View style={styles.flex}>
            <Blocks nodes={item.children} context={context} />
          </View>
        </View>
      ))}
    </View>
  )
}

/** The rows of a table, from its sections too. */
const rowsOf = (nodes: HtmlNode[]): HtmlElement[] =>
  nodes
    .filter(isElement)
    .flatMap((node) =>
      node.tag === 'tr'
        ? [node]
        : ['thead', 'tbody', 'tfoot'].includes(node.tag)
          ? rowsOf(node.children)
          : [],
    )

function TableBlock({ element, context }: { element: HtmlElement; context: Context }) {
  const rows = rowsOf(element.children).map((row) =>
    row.children
      .filter(isElement)
      .filter((cell) => cell.tag === 'td' || cell.tag === 'th')
      .map((cell) => ({ cell, span: spanOf(cell.attrs.colspan) })),
  )
  const columns = rows.reduce(
    (most, row) =>
      Math.max(
        most,
        row.reduce((n, c) => n + c.span, 0),
      ),
    0,
  )
  // One column is a layout table (Moodle's editor makes them): its content, without a grid.
  if (columns <= 1)
    return <Blocks nodes={rows.flat().flatMap((c) => c.cell.children)} context={context} />
  const caption = element.children.find(
    (node): node is HtmlElement => isElement(node) && node.tag === 'caption',
  )
  // As wide as the words need, within reason: every cell of a column the same.
  const widths = Array.from({ length: columns }, () => 72)
  for (const row of rows) {
    let at = 0
    for (const { cell, span } of row) {
      const words = textOf(cell.children).trim()
      if (span === 1) widths[at] = Math.max(widths[at], Math.min(220, 28 + words.length * 10))
      at += span
    }
  }
  return (
    <View style={styles.tableBox}>
      {caption ? (
        <Paragraph runs={runsOf(caption.children)} context={context} style={styles.bold} />
      ) : null}
      <ScrollView horizontal>
        <View style={styles.table}>
          {rows.map((row, r) => {
            let at = 0
            return (
              <View key={r} style={[styles.row, r > 0 && styles.rowLine]}>
                {row.map(({ cell, span }, c) => {
                  const width = widths.slice(at, at + span).reduce((n, w) => n + w, 0)
                  at += span
                  return (
                    <View key={c} style={[styles.cell, { width }]}>
                      <Blocks
                        nodes={
                          cell.tag === 'th'
                            ? [{ tag: 'b', attrs: {}, children: cell.children }]
                            : cell.children
                        }
                        context={context}
                      />
                    </View>
                  )
                })}
              </View>
            )
          })}
        </View>
      </ScrollView>
    </View>
  )
}

/** A picture: its own size, as wide as the text at most; a tap opens it in the image viewer. */
function Picture({ element, context }: { element: HtmlElement; context: Context }) {
  const { t } = useTranslation()
  const openFile = useOpenFile()
  const { src, alt } = element.attrs
  const fileId = fileIdIn(src)
  const given = { width: Number(element.attrs.width), height: Number(element.attrs.height) }
  const [size, setSize] = useState(given.width > 0 && given.height > 0 ? given : null)
  const [failed, setFailed] = useState(false)
  /** The text's width. Yoga takes a ratio from the width before `maxWidth`, so it's worked out here. */
  const [room, setRoom] = useState(0)
  const width = size && room ? Math.min(size.width, room) : null
  const uri = fileId ? context.links.get(fileId) : /^(https?|data):/i.test(src ?? '') ? src : null
  const label = alt?.trim() || t('html.picture')
  if (failed || (!fileId && !uri))
    return alt?.trim() ? <Text style={[context.base, styles.muted]}>{alt.trim()}</Text> : null
  const image = (
    <Image
      // Kept by its file, not its address: the address is a new short-lived link each time.
      source={uri ? { uri, cacheKey: fileId ?? undefined } : null}
      style={[
        styles.picture,
        size && width ? { width, height: pictureHeight(width, size) } : styles.pictureWaiting,
      ]}
      contentFit="contain"
      transition={150}
      accessibilityLabel={label}
      onLoad={(e) => {
        const { width, height } = e.source
        if (!size && width > 0 && height > 0) setSize({ width, height })
      }}
      onError={() => {
        if (uri) setFailed(true)
      }}
    />
  )
  const onLayout = (e: LayoutChangeEvent) => setRoom(e.nativeEvent.layout.width)
  if (!fileId) return <View onLayout={onLayout}>{image}</View>
  return (
    <Pressable
      onLayout={onLayout}
      accessibilityRole="imagebutton"
      accessibilityLabel={label}
      accessibilityHint={t('html.openPicture')}
      onPress={() =>
        openFile(
          { fileId, name: label, mimeType: 'image/*', size: null, modifiedAt: null },
          null,
          context.courseId,
        )
      }
    >
      {image}
    </Pressable>
  )
}

/** A recording in the text: a button that plays it in the file viewer. */
function Media({ element, context }: { element: HtmlElement; context: Context }) {
  const { t } = useTranslation()
  const source = element.children.find((n): n is HtmlElement => isElement(n) && n.tag === 'source')
  const target = targetOf(element.attrs.src ?? source?.attrs.src ?? '')
  if (!target) return null
  const label = t(element.tag === 'video' ? 'html.playVideo' : 'html.playAudio')
  return (
    <View style={styles.start}>
      <Button
        label={label}
        icon="playArrow"
        variant="tonal"
        size="sm"
        onPress={() => context.onLink(target, element.attrs.title || label)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  blocks: { gap: space.sm },
  // Its whole height while folded: a box clipped by its parent would be squeezed instead.
  measured: { position: 'relative', flexShrink: 0 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  bold: { fontFamily: 'RobotoFlex-Bold' },
  italic: { fontStyle: 'italic' },
  small: { fontSize: 12 },
  code: {
    fontFamily: 'monospace',
    fontSize: 14,
    backgroundColor: color.surfaceContainerHighest,
  },
  link: { color: color.primary, textDecorationLine: 'underline' },
  more: { alignItems: 'flex-start', marginLeft: -space.md },
  rule: { height: 1, backgroundColor: color.outlineVariant },
  list: { gap: space.xs },
  item: { flexDirection: 'row', gap: space.sm },
  marker: { minWidth: 20, color: color.onSurfaceVariant, textAlign: 'right' },
  flex: { flex: 1, minWidth: 0 },
  indent: { paddingLeft: space.lg },
  quote: { borderLeftWidth: 3, borderLeftColor: color.outlineVariant, paddingLeft: space.md },
  pre: { borderRadius: radius.md, backgroundColor: color.surfaceContainerHighest },
  preInner: { padding: space.md },
  tableBox: { gap: space.xs },
  table: { borderRadius: radius.sm, borderWidth: 1, borderColor: color.outlineVariant },
  row: { flexDirection: 'row' },
  rowLine: { borderTopWidth: 1, borderTopColor: color.outlineVariant },
  cell: { paddingHorizontal: space.md, paddingVertical: space.sm },
  picture: { width: '100%', borderRadius: radius.sm },
  pictureWaiting: { height: 160, backgroundColor: color.surfaceContainerHigh },
  start: { alignItems: 'flex-start' },
  // Room between the lines to tap a blank.
  withGaps: { lineHeight: 40 },
  gap: { color: color.onSurfaceVariant, backgroundColor: color.surfaceContainerHighest },
  gapFilled: { color: color.primary, fontFamily: type.titleM.fontFamily },
})
