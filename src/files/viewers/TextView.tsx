import { FlashList } from '@shopify/flash-list'
import * as Clipboard from 'expo-clipboard'
import { File } from 'expo-file-system'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PixelRatio, ScrollView, StyleSheet, View } from 'react-native'

import { IconButton } from '@/components/Button'
import { LoadingIndicator } from '@/components/Shape'
import { MenuButton } from '@/components/Menu'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { color, space } from '@/theme'

import { decodeText, ENCODINGS, type Encoding } from '../text'
import { colouredLines, languageOf, plainLines, type Run } from './highlight'
import { Toolbar } from './Toolbar'

/** Over this, a file shows without colouring (`mobile-d/04` §4.2). */
const COLOUR_LIMIT = 2 * 1024 * 1024

const FONT = 13
const LINE = 20
/** A monospace advance is 0.6 em (at the phone's font size): the width unwrapped lines need. */
const charWidth = () => FONT * 0.6 * PixelRatio.getFontScale()

export const ENCODING_NAMES: Record<Encoding, string> = {
  'utf-8': 'UTF-8',
  'windows-1250': 'Windows-1250',
  'iso-8859-2': 'ISO-8859-2',
}

/** A text file's bytes, read once it is on the phone. */
export function useBytes(uri: string): Uint8Array | null | 'failed' {
  const [bytes, setBytes] = useState<Uint8Array | null | 'failed'>(null)
  useEffect(() => {
    let live = true
    new File(uri)
      .bytes()
      .then((read) => live && setBytes(read))
      .catch(() => live && setBytes('failed'))
    return () => {
      live = false
    }
  }, [uri])
  return bytes
}

/**
 * Text and code (`mobile-d/04` §4.2): monospace lines with their numbers, coloured for the
 * languages UPT courses use, **Wrap lines**, **Copy all** and the encoding (UTF-8 when it is
 * valid, else Windows-1250; the student can pick). Lines are a virtualised list, so a 10 000-line
 * file scrolls.
 */
export function TextView({
  name,
  uri,
  top,
  language = languageOf(name),
  onFailed,
}: {
  name: string
  uri: string
  top: number
  language?: string | null
  onFailed: () => void
}) {
  const bytes = useBytes(uri)
  const [encoding, setEncoding] = useState<Encoding | null>(null)
  useEffect(() => {
    if (bytes === 'failed') onFailed()
  }, [bytes, onFailed])
  const decoded = useMemo(
    () => (bytes && bytes !== 'failed' ? decodeText(bytes, encoding) : null),
    [bytes, encoding],
  )
  if (!decoded || bytes === 'failed' || !bytes) {
    return (
      <View style={[styles.canvas, styles.center]}>
        <LoadingIndicator />
      </View>
    )
  }
  return (
    <Lines
      text={decoded.text}
      encoding={decoded.encoding}
      onEncoding={setEncoding}
      language={bytes.length <= COLOUR_LIMIT ? language : null}
      top={top}
    />
  )
}

/** The lines, plain at once and coloured a moment later (a big file colours off the first paint). */
export function Lines({
  text,
  encoding,
  onEncoding,
  language,
  top,
  toolbar = true,
}: {
  text: string
  encoding?: Encoding
  onEncoding?: (encoding: Encoding) => void
  language: string | null
  top: number
  toolbar?: boolean
}) {
  const { t } = useTranslation()
  const snackbar = useSnackbar()
  const [wrap, setWrap] = useState(false)
  const plain = useMemo(() => plainLines(text), [text])
  const [coloured, setColoured] = useState<{ text: string; lines: Run[][] } | null>(null)
  useEffect(() => {
    if (!language) return
    const timer = setTimeout(() => setColoured({ text, lines: colouredLines(text, language) }), 50)
    return () => clearTimeout(timer)
  }, [text, language])
  const lines = coloured?.text === text && language ? coloured.lines : plain
  const digits = String(lines.length).length
  const char = charWidth()
  const gutter = digits * char + space.lg
  const longest = useMemo(
    () => plain.reduce((n, l) => Math.max(n, l[0]?.text.length ?? 0), 0),
    [plain],
  )
  const width = gutter + longest * char + space.xl

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(text)
      snackbar(t('file.copied'))
    } catch {
      snackbar(t('file.notCopied'))
    }
  }

  const list = (
    <FlashList
      data={lines}
      keyExtractor={(_, i) => String(i)}
      contentContainerStyle={styles.listEnd}
      // A header rather than padding: it follows `top` (a banner over the file) as it changes.
      ListHeaderComponent={<View style={{ height: top + space.sm }} />}
      renderItem={({ item, index }) => (
        <View style={styles.row}>
          <Text
            style={[styles.code, styles.number, { width: gutter }]}
            accessible={false}
            importantForAccessibility="no"
          >
            {index + 1}
          </Text>
          <Text style={[styles.code, wrap && styles.flex]} selectable>
            {item.length === 0
              ? ' '
              : item.map((run, i) => (
                  <Text
                    key={i}
                    style={
                      run.color
                        ? { color: run.color, fontStyle: run.italic ? 'italic' : 'normal' }
                        : undefined
                    }
                  >
                    {run.text}
                  </Text>
                ))}
          </Text>
        </View>
      )}
    />
  )

  return (
    <View style={styles.canvas}>
      {wrap ? (
        list
      ) : (
        <ScrollView horizontal contentContainerStyle={{ minWidth: '100%' }}>
          <View style={{ width }}>{list}</View>
        </ScrollView>
      )}
      {toolbar ? (
        <Toolbar>
          <IconButton
            icon="wrapText"
            label={wrap ? t('file.noWrap') : t('file.wrap')}
            selected={wrap}
            onPress={() => setWrap(!wrap)}
          />
          <IconButton icon="contentCopy" label={t('file.copyAll')} onPress={() => void copy()} />
          {encoding && onEncoding ? (
            <MenuButton
              icon="textSnippet"
              label={t('file.encoding', { name: ENCODING_NAMES[encoding] })}
              items={ENCODINGS.map((e) => ({
                icon: e === encoding ? 'check' : undefined,
                label: ENCODING_NAMES[e],
                onPress: () => onEncoding(e),
              }))}
              above
            />
          ) : null}
        </Toolbar>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  canvas: { flex: 1, backgroundColor: color.surfaceContainerLowest },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', paddingLeft: space.xs, paddingRight: space.lg },
  code: { fontFamily: 'monospace', fontSize: FONT, lineHeight: LINE, color: color.onSurface },
  number: { textAlign: 'right', paddingRight: space.md, color: color.outline },
  flex: { flex: 1 },
  listEnd: { paddingBottom: 120 },
})
