import { marked, type Token, type Tokens } from 'marked'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View, type TextStyle } from 'react-native'

import { Button } from '@/components/Button'
import { LoadingIndicator } from '@/components/Shape'
import { openLink } from '@/components/openLink'
import { Text } from '@/components/Text'
import { color, radius, space, type } from '@/theme'

import { decodeText } from '../text'
import { Lines, useBytes } from './TextView'
import { Toolbar } from './Toolbar'

const HEADING: Record<number, TextStyle> = {
  1: type.headlineS,
  2: type.titleL,
  3: type.titleM,
  4: type.titleS,
  5: type.labelL,
  6: type.labelL,
}

/** Only web links open; anything else (a relative path, `javascript:`) stays text. */
const isWebLink = (href: string) => /^https?:\/\//i.test(href)

/** Inline tokens as nested text runs. */
function Inline({ tokens }: { tokens: Token[] | undefined }) {
  if (!tokens) return null
  return (
    <>
      {tokens.map((token, i) => {
        switch (token.type) {
          case 'strong':
            return (
              <Text key={i} style={styles.strong}>
                <Inline tokens={token.tokens} />
              </Text>
            )
          case 'em':
            return (
              <Text key={i} style={styles.em}>
                <Inline tokens={token.tokens} />
              </Text>
            )
          case 'del':
            return (
              <Text key={i} style={styles.del}>
                <Inline tokens={token.tokens} />
              </Text>
            )
          case 'codespan':
            return (
              <Text key={i} style={styles.codespan}>
                {(token as Tokens.Codespan).text}
              </Text>
            )
          case 'link': {
            const link = token as Tokens.Link
            return isWebLink(link.href) ? (
              <Text
                key={i}
                style={styles.link}
                accessibilityRole="link"
                onPress={() => openLink(link.href)}
              >
                <Inline tokens={link.tokens} />
              </Text>
            ) : (
              <Inline key={i} tokens={link.tokens} />
            )
          }
          case 'image':
            // Images in a course's Markdown point at files beside it: their description stands in.
            return (
              <Text key={i} style={styles.muted}>
                {(token as Tokens.Image).text}
              </Text>
            )
          case 'br':
            return <Text key={i}>{'\n'}</Text>
          case 'text':
          case 'escape':
            return 'tokens' in token && token.tokens ? (
              <Inline key={i} tokens={token.tokens} />
            ) : (
              <Text key={i}>{decodeEntities((token as Tokens.Text).text)}</Text>
            )
          default:
            return <Text key={i}>{decodeEntities(token.raw)}</Text>
        }
      })}
    </>
  )
}

/** marked leaves HTML entities in text: the common ones read as their characters. */
function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

/** Block tokens as views. */
function Blocks({ tokens }: { tokens: Token[] }) {
  return (
    <>
      {tokens.map((token, i) => (
        <Block key={i} token={token} />
      ))}
    </>
  )
}

function Block({ token }: { token: Token }) {
  switch (token.type) {
    case 'heading': {
      const heading = token as Tokens.Heading
      return (
        <Text
          style={[HEADING[heading.depth] ?? type.titleM, styles.ink, styles.heading]}
          accessibilityRole="header"
        >
          <Inline tokens={heading.tokens} />
        </Text>
      )
    }
    case 'paragraph':
      return (
        <Text style={[type.bodyL, styles.ink]} selectable>
          <Inline tokens={(token as Tokens.Paragraph).tokens} />
        </Text>
      )
    case 'text':
      return (
        <Text style={[type.bodyL, styles.ink]} selectable>
          <Inline tokens={(token as Tokens.Text).tokens ?? [token]} />
        </Text>
      )
    case 'list': {
      const list = token as Tokens.List
      const start = typeof list.start === 'number' ? list.start : 1
      return (
        <View style={styles.list}>
          {list.items.map((item, i) => (
            <View key={i} style={styles.item}>
              <Text style={[type.bodyL, styles.muted, styles.bullet]}>
                {item.task ? (item.checked ? '☑' : '☐') : list.ordered ? `${start + i}.` : '•'}
              </Text>
              <View style={styles.flex}>
                <Blocks tokens={item.tokens} />
              </View>
            </View>
          ))}
        </View>
      )
    }
    case 'code':
      return (
        <ScrollView horizontal style={styles.codeBlock} contentContainerStyle={styles.codeInner}>
          <Text style={styles.code} selectable>
            {(token as Tokens.Code).text}
          </Text>
        </ScrollView>
      )
    case 'blockquote':
      return (
        <View style={styles.quote}>
          <Blocks tokens={(token as Tokens.Blockquote).tokens} />
        </View>
      )
    case 'hr':
      return <View style={styles.hr} />
    case 'table': {
      const table = token as Tokens.Table
      return (
        <ScrollView horizontal>
          <View style={styles.table}>
            {[table.header, ...table.rows].map((row, r) => (
              <View key={r} style={[styles.tableRow, r === 0 && styles.tableHead]}>
                {row.map((cell, c) => (
                  <Text
                    key={c}
                    style={[type.bodyM, styles.ink, styles.cell, r === 0 && styles.strong]}
                  >
                    <Inline tokens={cell.tokens} />
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      )
    }
    case 'html':
      return (
        <Text style={[type.bodyM, styles.muted]} selectable>
          {token.raw.trim()}
        </Text>
      )
    case 'space':
      return null
    default:
      return (
        <Text style={[type.bodyL, styles.ink]} selectable>
          {token.raw}
        </Text>
      )
  }
}

/**
 * A Markdown file (`mobile-d/04` §4.2): rendered as the app's own text (headings, lists, code,
 * quotes, tables; web links open in the browser, raw HTML shows as text), with **Source** for the
 * file as it is.
 */
export function MarkdownView({
  uri,
  top,
  onFailed,
}: {
  uri: string
  top: number
  onFailed: () => void
}) {
  const { t } = useTranslation()
  const bytes = useBytes(uri)
  const [source, setSource] = useState(false)
  const text = useMemo(
    () => (bytes && bytes !== 'failed' ? decodeText(bytes, null).text : null),
    [bytes],
  )
  const tokens = useMemo(() => {
    if (text === null) return null
    try {
      return marked.lexer(text)
    } catch {
      return null
    }
  }, [text])
  useEffect(() => {
    if (bytes === 'failed') onFailed()
  }, [bytes, onFailed])
  if (bytes === 'failed') return null
  if (text === null) {
    return (
      <View style={[styles.canvas, styles.center]}>
        <LoadingIndicator />
      </View>
    )
  }
  const toggle = (
    <Toolbar>
      <Button
        label={source ? t('file.rendered') : t('file.source')}
        icon={source ? 'article' : 'code'}
        variant="text"
        onPress={() => setSource(!source)}
      />
    </Toolbar>
  )
  if (source || !tokens) {
    return (
      <View style={styles.canvas}>
        <Lines text={text} language="markdown" top={top} toolbar={false} />
        {tokens ? toggle : null}
      </View>
    )
  }
  return (
    <View style={styles.page}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: top + space.lg }]}>
        <Blocks tokens={tokens} />
      </ScrollView>
      {toggle}
    </View>
  )
}

const styles = StyleSheet.create({
  canvas: { flex: 1, backgroundColor: color.surfaceContainerLowest },
  page: { flex: 1, backgroundColor: color.surface },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { gap: space.md, paddingHorizontal: space.lg, paddingBottom: 120 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  heading: { marginTop: space.sm },
  strong: { fontFamily: 'RobotoFlex-SemiBold' },
  em: { fontStyle: 'italic' },
  del: { textDecorationLine: 'line-through' },
  link: { color: color.primary, textDecorationLine: 'underline' },
  codespan: {
    fontFamily: 'monospace',
    fontSize: 14,
    backgroundColor: color.surfaceContainerHigh,
  },
  list: { gap: space.xs },
  item: { flexDirection: 'row', gap: space.sm },
  bullet: { minWidth: 20, textAlign: 'right' },
  flex: { flex: 1, gap: space.xs },
  codeBlock: { borderRadius: radius.md, backgroundColor: color.surfaceContainerHigh },
  codeInner: { padding: space.md },
  code: { fontFamily: 'monospace', fontSize: 13, lineHeight: 20, color: color.onSurface },
  quote: {
    gap: space.sm,
    paddingLeft: space.md,
    borderLeftWidth: 3,
    borderLeftColor: color.outlineVariant,
  },
  hr: { height: 1, backgroundColor: color.outlineVariant, marginVertical: space.sm },
  table: { borderRadius: radius.sm, overflow: 'hidden' },
  tableRow: { flexDirection: 'row', backgroundColor: color.surfaceContainer, marginBottom: 1 },
  tableHead: { backgroundColor: color.surfaceContainerHigh },
  cell: { minWidth: 96, maxWidth: 240, paddingHorizontal: space.md, paddingVertical: space.sm },
})
