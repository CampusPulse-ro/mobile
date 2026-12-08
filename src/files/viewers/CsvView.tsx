import { FlashList } from '@shopify/flash-list'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PixelRatio, ScrollView, StyleSheet, View } from 'react-native'

import { Button } from '@/components/Button'
import { LoadingIndicator } from '@/components/Shape'
import { Text } from '@/components/Text'
import { color, space, type } from '@/theme'

import { decodeText } from '../text'
import { Lines, useBytes } from './TextView'
import { Toolbar } from './Toolbar'

const MAX_ROWS = 2000
const MAX_COLS = 200
/**
 * A column's width: its longest value up to 32 characters, at a generous 0.62 em of the body font
 * (Roboto Flex's wide letters and the phone's font size included), so values aren't cut.
 */
const charWidth = () => 14 * 0.62 * PixelRatio.getFontScale()
const ROW_HEIGHT = 40

export interface Sheet {
  rows: string[][]
  cut: boolean
}

/** CSV or TSV (the web's `parseCsv`): the delimiter guessed from the first line, quotes honoured. */
export function parseCsv(text: string): Sheet {
  const first = text.slice(0, text.indexOf('\n') >>> 0)
  const delimiter = [',', ';', '\t'].sort(
    (a, b) => first.split(b).length - first.split(a).length,
  )[0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let cut = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"' && cell === '') quoted = true
    else if (char === delimiter) {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      if (rows.length >= MAX_ROWS) {
        cut = i < text.length - 1
        break
      }
    } else cell += char
  }
  if (!cut && (cell || row.length)) {
    row.push(cell)
    rows.push(row)
  }
  return {
    rows: rows.map((r) => r.slice(0, MAX_COLS)),
    cut: cut || rows.some((r) => r.length > MAX_COLS),
  }
}

/** "A", "B", … "Z", "AA": a sheet's column letters. */
function letters(index: number): string {
  let n = index + 1
  let name = ''
  while (n > 0) {
    const r = (n - 1) % 26
    name = String.fromCharCode(65 + r) + name
    n = Math.floor((n - 1) / 26)
  }
  return name
}

/**
 * A CSV or TSV file as a table (`mobile-d/04` §4.2): column letters and row numbers as headers,
 * scrolling both ways, the first 2000 rows and 200 columns (with a note), and **Source**.
 */
export function CsvView({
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
  const sheet = useMemo(() => (text === null ? null : parseCsv(text)), [text])
  useEffect(() => {
    if (bytes === 'failed') onFailed()
  }, [bytes, onFailed])

  const columns = useMemo(() => {
    if (!sheet) return []
    const count = sheet.rows.reduce((n, r) => Math.max(n, r.length), 0)
    return Array.from({ length: count }, (_, c) => {
      const longest = sheet.rows.reduce((n, r) => Math.max(n, (r[c] ?? '').length), 1)
      return Math.max(64, Math.min(32, longest) * charWidth() + space.lg * 2)
    })
  }, [sheet])

  if (bytes === 'failed') return null
  if (!sheet || text === null) {
    return (
      <View style={[styles.canvas, styles.center]}>
        <LoadingIndicator />
      </View>
    )
  }
  const toggle = (
    <Toolbar>
      <Button
        label={source ? t('file.table') : t('file.source')}
        icon={source ? 'tableChart' : 'code'}
        variant="text"
        onPress={() => setSource(!source)}
      />
    </Toolbar>
  )
  if (source) {
    return (
      <View style={styles.canvas}>
        <Lines text={text} language={null} top={top} toolbar={false} />
        {toggle}
      </View>
    )
  }
  const gutter = String(sheet.rows.length).length * 9 + space.lg * 2
  const width = gutter + columns.reduce((a, b) => a + b, 0)
  const header = (
    <View style={[styles.row, styles.head]}>
      <View style={[styles.cell, { width: gutter }]} />
      {columns.map((w, c) => (
        <View key={c} style={[styles.cell, { width: w }]}>
          <Text style={[type.labelM, styles.muted]}>{letters(c)}</Text>
        </View>
      ))}
    </View>
  )
  return (
    <View style={styles.canvas}>
      <ScrollView horizontal contentContainerStyle={{ paddingTop: top }}>
        <View style={{ width }}>
          {header}
          <View style={styles.flex}>
            <FlashList
              data={sheet.rows}
              keyExtractor={(_, i) => String(i)}
              contentContainerStyle={{ paddingBottom: 120 }}
              ListFooterComponent={
                sheet.cut ? (
                  <Text style={[type.bodyM, styles.muted, styles.note]}>
                    {t('file.sheetCut', { rows: MAX_ROWS, columns: MAX_COLS })}
                  </Text>
                ) : null
              }
              renderItem={({ item, index }) => (
                <View style={styles.row}>
                  <View style={[styles.cell, styles.number, { width: gutter }]}>
                    <Text style={[type.labelM, styles.muted]}>{index + 1}</Text>
                  </View>
                  {columns.map((w, c) => (
                    <View key={c} style={[styles.cell, { width: w }]}>
                      <Text style={[type.bodyM, styles.ink]} numberOfLines={1} selectable>
                        {item[c] ?? ''}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            />
          </View>
        </View>
      </ScrollView>
      {toggle}
    </View>
  )
}

const styles = StyleSheet.create({
  canvas: { flex: 1, backgroundColor: color.surfaceContainerLowest },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    height: ROW_HEIGHT,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.outlineVariant,
  },
  head: { backgroundColor: color.surfaceContainer },
  cell: {
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: color.outlineVariant,
  },
  number: { backgroundColor: color.surfaceContainer },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  note: { padding: space.lg },
})
