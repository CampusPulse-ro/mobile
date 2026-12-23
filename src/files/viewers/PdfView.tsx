import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import PdfRendererView, { type PdfRendererViewRefType } from 'react-native-pdf-renderer'

import { Button, IconButton } from '@/components/Button'
import { Text } from '@/components/Text'
import { color, radius, space, type } from '@/theme'

import { placeIn, rememberPlace } from '../store'
import { Toolbar } from './Toolbar'

/**
 * The renderer opens `source` as a plain path (it only strips `file://`), so the file's URI is
 * decoded: a teacher's file name has spaces and brackets.
 */
function pathOf(uri: string): string {
  try {
    return decodeURIComponent(uri.replace(/^file:\/\//, ''))
  } catch {
    return uri
  }
}

/**
 * A PDF (spike S4: Android's own renderer): continuous pages fitted to the width, pinch and
 * double-tap zoom, a page counter with previous and next in thumb reach, and the page remembered
 * per file ("Back to page 14", the web's chip). A PDF the renderer can't open (a password, a
 * broken file) says so; Open with is in the bar's menu.
 */
export function PdfView({
  fileId,
  uri,
  top,
  onFailed,
}: {
  fileId: string
  uri: string
  /** Where the canvas starts under the bar. */
  top: number
  onFailed: () => void
}) {
  const { t } = useTranslation()
  const pdf = useRef<PdfRendererViewRefType>(null)
  const opened = useRef(false)
  const [page, setPage] = useState(0)
  const [total, setTotal] = useState(0)
  // Where the student left this file last time, offered once (page numbers from 1).
  const [resume, setResume] = useState<number | null>(() => {
    const at = placeIn(fileId)
    return at !== null && at > 1 ? at : null
  })

  const go = (index: number) => {
    if (index < 0 || (total > 0 && index >= total)) return
    pdf.current?.scrollToIndex(index)
  }

  return (
    <View style={styles.canvas}>
      {/* Android draws the pages as pictures, so TalkBack can't read them: it says so, and how. */}
      <View
        style={[styles.fill, { marginTop: top }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          total > 0
            ? t('file.pagesAsPictures', { page: page + 1, total })
            : t('file.pagesAsPicturesNoCount')
        }
      >
        <PdfRendererView
          ref={pdf}
          style={styles.fill}
          source={pathOf(uri)}
          distanceBetweenPages={8}
          maxZoom={5}
          maxPageResolution={2048}
          onPageChange={(at, pages) => {
            setPage(at)
            setTotal(pages)
            // The renderer reports page 1 as it opens: that isn't the student going back to it.
            const first = !opened.current
            opened.current = true
            if (first && at === 0) return
            // Page 1 is no place to come back to.
            rememberPlace(fileId, at > 0 ? at + 1 : null)
            if (at > 0) setResume(null)
          }}
          onError={onFailed}
        />
      </View>
      {resume !== null ? (
        <View style={[styles.resume, { top: top + space.sm }]}>
          <Button
            label={t('file.backToPage', { page: resume })}
            variant="tonal"
            onPress={() => {
              go(resume - 1)
              setResume(null)
            }}
          />
          <IconButton
            icon="close"
            label={t('file.startOver')}
            variant="tonal"
            onPress={() => {
              rememberPlace(fileId, null)
              setResume(null)
            }}
          />
        </View>
      ) : null}
      {total > 0 ? (
        <Toolbar>
          <IconButton
            icon="chevronLeft"
            label={t('file.previousPage')}
            disabled={page === 0}
            onPress={() => go(page - 1)}
          />
          <Text
            style={[type.labelL, styles.count]}
            accessibilityLabel={t('file.pageOfTotal', { page: page + 1, total })}
          >
            {`${page + 1} / ${total}`}
          </Text>
          <IconButton
            icon="chevronRight"
            label={t('file.nextPage')}
            disabled={page >= total - 1}
            onPress={() => go(page + 1)}
          />
        </Toolbar>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  canvas: { flex: 1, backgroundColor: color.surfaceContainerLowest },
  fill: { flex: 1 },
  resume: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    padding: space.xs,
    borderRadius: radius.full,
    backgroundColor: color.surfaceContainerHigh,
  },
  count: { minWidth: 72, textAlign: 'center', color: color.onSurface },
})
