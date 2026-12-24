import { File } from 'expo-file-system'
import { StatusBar } from 'expo-status-bar'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeIn, FadeOut, useSharedValue } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAssignmentText } from '@/activity/text'
import { Banner } from '@/components/Banner'
import { Button, IconButton } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { MenuButton, type MenuItem } from '@/components/Menu'
import { isUnder } from '@/components/address'
import { openLink } from '@/components/openLink'
import { LoadingIndicator } from '@/components/Shape'
import { useSnackbar, useSnackbarOffset } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { BAR, TopAppBar } from '@/components/TopAppBar'
import { campusVirtualUrl } from '@/config'
import { fileTypeOf } from '@/courses/model'
import { useFileActions } from '@/files/actions'
import { officeSource, STREAMED, viewerOf } from '@/files/kinds'
import { isFileId } from '@/files/ids'
import type { FileParams } from '@/files/open'
import { previewRefOf, usePreview } from '@/files/preview'
import { isOurFile, unsave, useIsSaved, type FileRef } from '@/files/store'
import { useEntrySource } from '@/files/useEntrySource'
import { saveFile, useFileSource } from '@/files/useFileSource'
import { ArchiveView } from '@/files/viewers/ArchiveView'
import { CsvView } from '@/files/viewers/CsvView'
import { FileCard } from '@/files/viewers/FileCard'
import { ImageView } from '@/files/viewers/ImageView'
import { MarkdownView } from '@/files/viewers/MarkdownView'
import { AudioFile, VideoFile } from '@/files/viewers/MediaView'
import { OfficeWaiting, useEndMessage } from '@/files/viewers/OfficeView'
import { PdfView } from '@/files/viewers/PdfView'
import { TextView } from '@/files/viewers/TextView'
import { useDateTimeFormat } from '@/i18n/format'
import { color, space, type } from '@/theme'

/** The toolbar's height above the bottom edge: snackbars sit over it. */
const TOOLBAR_SPACE = 72

/**
 * A Campus Virtual file in the app (`mobile-d/04` §4.2), `/file/<fileId>`: a small bar with the
 * name, what it is ("PDF, 340 KB, updated 3 Dec") and whether it came from the phone, **Save for
 * offline**, **Share**, and ⋮ (**Open with…**, **Save to Downloads**, **Open on Campus Virtual**);
 * under it the type's viewer on a black canvas. A file opened once is kept, so it opens again at
 * once and offline; a saved copy older than Campus Virtual's says so.
 */
export default function FileScreen() {
  const params = useLocalSearchParams<FileParams>()
  // Any app or page can open this address: only a file's id, or a file of ours on this phone.
  const isFile = params.src
    ? (params.entry !== undefined || params.local === '1') && isOurFile(params.src)
    : isFileId(params.fileId ?? '')
  return isFile ? <FileView params={params} /> : <NoFile />
}

/** Nothing that this address names. */
function NoFile() {
  const { t } = useTranslation()
  const router = useRouter()
  return (
    <View style={styles.screen}>
      <Centered>
        <EmptyState icon="search" title={t('file.goneTitle')}>
          {t('file.gone')}
        </EmptyState>
      </Centered>
      <TopAppBar
        title={t('file.untitled')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        backLabel={t('nav.back')}
      />
    </View>
  )
}

function FileView({ params }: { params: Partial<FileParams> }) {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const text = useAssignmentText()
  const format = useDateTimeFormat()
  const snackbar = useSnackbar()
  useSnackbarOffset(TOOLBAR_SPACE)

  const sizeParam = Number(params.size)
  // A file inside a zip (`entry`, taken out of the zip's copy `src`) is shown, not a Campus
  // Virtual file: no Save for offline, no Campus Virtual page.
  const entry = params.entry && params.src ? params.entry : null
  const entryName = entry ? (entry.split('/').pop() ?? entry) : null
  // A file staged for a hand-in (not sent yet): shown from the phone as it is.
  const local = !entry && params.local === '1' && params.src ? params.src : null
  const file: FileRef = local
    ? {
        fileId: `local:${params.name ?? ''}`,
        name: params.name || t('file.untitled'),
        mimeType: params.mime ?? null,
        size: null,
        modifiedAt: null,
      }
    : entry
      ? {
          fileId: `${params.fileId ?? ''}::${entry}`,
          name: entryName ?? t('file.untitled'),
          mimeType: null,
          size: null,
          modifiedAt: null,
        }
      : {
          fileId: params.fileId ?? '',
          name: params.name || t('file.untitled'),
          mimeType: params.mime ?? null,
          size: Number.isFinite(sizeParam) && params.size ? sizeParam : null,
          modifiedAt: params.modified ?? null,
        }
  const kind = viewerOf(file.name, file.mimeType)
  const office = kind === 'office' && !entry && !local
  const source = useFileSource(
    file,
    entry || local || kind === 'other' || kind === 'office'
      ? 'none'
      : STREAMED.has(kind)
        ? 'stream'
        : 'whole',
  )
  const inZip = useEntrySource(entry ? (params.src ?? null) : null, entry)
  const preview = usePreview(file, office)
  const ready = local
    ? local
    : entry
      ? inZip.state === 'ready'
        ? inZip.uri
        : null
      : source.state === 'ready'
        ? source.uri
        : null
  const actions = useFileActions(file, ready, { local: entry !== null || local !== null })
  const pdf = previewRefOf(file)
  const pdfActions = useFileActions(pdf, preview.state === 'ready' ? preview.uri : null, {
    local: true,
  })
  const saved = useIsSaved(file.fileId)
  const courseParam = Number(params.course)
  const courseId = Number.isInteger(courseParam) && courseParam > 0 ? courseParam : null
  const [saving, setSaving] = useState(false)
  const [olderGone, setOlderGone] = useState(false)
  // The viewer couldn't show what it was given (a broken or protected file): the card instead.
  const [broken, setBroken] = useState(false)
  // A stream first says whether it is the file: when it can't be read, the source's state tells why.
  const stopped = source.state === 'stream' ? source.stopped : null
  const onFailed = useCallback(() => {
    if (!stopped) setBroken(true)
    else void stopped().then((readable) => (readable ? setBroken(true) : undefined))
  }, [stopped])
  // An image's single tap hides the bar (and the status bar), the Photos idiom.
  const [chrome, setChrome] = useState(true)
  const solid = useSharedValue(8)
  const endMessage = useEndMessage()

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'))
  /** A file inside the zip on screen opens in its own viewer. */
  const openEntry = (path: string) => {
    if (!ready) return
    router.push({
      pathname: '/file/[fileId]',
      params: { fileId: file.fileId, entry: path, src: ready, zip: file.name },
    })
  }

  const modified = file.modifiedAt ? Date.parse(file.modifiedAt) : NaN
  // A file opened from a search result (or a zip) comes without its size: the phone's copy has it.
  const size = file.size ?? (ready ? new File(ready).size : null)
  const meta = [
    t(`course.fileType.${fileTypeOf(file.name, file.mimeType)}`),
    size ? text.size(size) : null,
    Number.isNaN(modified) ? null : t('file.updated', { date: format.dayMonth(modified) }),
    preview.state === 'ready' ? t('file.convertedFrom', { from: officeSource(file.name) }) : null,
  ]
    .filter(Boolean)
    .join(', ')
  const fromPhone =
    (source.state === 'ready' && source.fromDevice) ||
    (preview.state === 'ready' && preview.fromDevice)
  const older = source.state === 'ready' && !olderGone ? source.older : null
  const where = local
    ? t('file.notSent')
    : entry
      ? t('file.inZip', { name: params.zip ?? '' })
      : saved
        ? t('file.savedOnPhone')
        : fromPhone
          ? t('file.fromPhone')
          : null

  /** Save for offline, or no longer (with Undo: the copy stays on the phone either way). */
  const toggleSave = async () => {
    if (saving) return
    if (saved) {
      unsave(file.fileId)
      snackbar(t('file.unsaved', { name: file.name }), {
        label: t('deadlines.undo'),
        onPress: () => void saveFile(file, courseId).catch(() => snackbar(t('file.saveFailed'))),
      })
      return
    }
    setSaving(true)
    try {
      await saveFile(file, courseId, { from: ready ?? undefined })
      snackbar(t('file.savedNow', { name: file.name }))
    } catch {
      snackbar(t('file.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  const menu: MenuItem[] = [
    { icon: 'apps', label: t('file.openWith'), onPress: actions.openWith },
    { icon: 'download', label: t('file.saveToDownloads'), onPress: actions.saveToDownloads },
  ]
  if (preview.state === 'ready')
    menu.push({
      icon: 'pictureAsPdf',
      label: t('file.savePdfToDownloads'),
      onPress: pdfActions.saveToDownloads,
    })
  // Not the download: the course keeps it, and it opens without internet.
  if (!entry && !local)
    menu.push({
      icon: 'hardDrive',
      label: t(saved ? 'file.forgetOffline' : 'file.keepOffline'),
      disabled: saving,
      onPress: () => void toggleSave(),
    })
  // A link from elsewhere can bring any address along: only Campus Virtual's own is offered as it.
  if (params.cv && isUnder(params.cv, campusVirtualUrl) && !entry && !local) {
    const cv = params.cv
    menu.push({ icon: 'openInNew', label: t('file.openOnCv'), onPress: () => openLink(cv) })
  }

  // The viewer starts under the bar, and under the "older version" banner while it shows.
  const [bannerHeight, setBannerHeight] = useState(0)
  const barBottom = insets.top + BAR
  const top = barBottom + (older ? bannerHeight + space.sm * 2 : 0)
  const card = (message?: string) => (
    <FileCard file={file} meta={meta} top={top} message={message} actions={actions} />
  )
  const offline = (retry: () => void) => (
    <Centered>
      <EmptyState
        icon="cloudOff"
        title={t('file.offlineTitle')}
        action={<Button label={t('file.retry')} variant="tonal" onPress={retry} />}
      >
        {t('file.notOnPhone')}
      </EmptyState>
    </Centered>
  )
  const failed = (retry: () => void) => (
    <Centered>
      <EmptyState
        icon="error"
        title={t('file.unreadable')}
        action={<Button label={t('file.retry')} variant="tonal" onPress={retry} />}
      />
    </Centered>
  )

  let body
  if (local && kind === 'office') body = card(t('file.officeStaged'))
  else if (entry && kind === 'office') body = card(t('file.officeInArchive'))
  else if (entry && inZip.state === 'opening') body = <Opening progress={null} />
  else if (entry && inZip.state === 'failed')
    body = card(inZip.reason === 'encrypted' ? t('file.zipPassword') : t('file.cantOpen'))
  else if (office) {
    if (broken) body = card(t('file.cantOpen'))
    else if (preview.state === 'ready')
      body = <PdfView fileId={pdf.fileId} uri={preview.uri} top={top} onFailed={onFailed} />
    else if (preview.state === 'ended') body = card(endMessage(preview.end))
    else if (preview.state === 'offline') body = offline(preview.retry)
    else if (preview.state === 'failed') body = failed(preview.retry)
    else
      body = (
        <OfficeWaiting
          name={file.name}
          status={preview.state === 'waiting' ? preview.status : null}
          slow={preview.state === 'waiting' && preview.slow}
          top={top}
          busy={actions.busy}
          onOpenWith={actions.openWith}
          onSave={actions.saveToDownloads}
        />
      )
  } else if (!entry && !local && source.state === 'opening')
    body = <Opening progress={source.progress} />
  else if (!entry && !local && source.state === 'offline') body = offline(source.retry)
  else if (!entry && !local && source.state === 'gone')
    body = (
      <Centered>
        <EmptyState icon="search" title={t('file.goneTitle')}>
          {t('file.gone')}
        </EmptyState>
      </Centered>
    )
  else if (!entry && !local && source.state === 'failed') body = failed(source.retry)
  else if (broken || kind === 'other' || (!entry && !local && source.state === 'later'))
    body = card(broken ? t('file.cantOpen') : undefined)
  else {
    const uri = ready ?? (source.state === 'stream' ? source.uri : '')
    const renew = !entry && !local && source.state === 'stream' ? source.renew : null
    switch (kind) {
      case 'pdf':
        body = <PdfView fileId={file.fileId} uri={uri} top={top} onFailed={onFailed} />
        break
      case 'image':
        body = (
          <ImageView
            uri={uri}
            name={file.name}
            onTap={() => setChrome(!chrome)}
            onClose={back}
            onFailed={onFailed}
          />
        )
        break
      case 'video':
        body = (
          <VideoFile fileId={file.fileId} uri={uri} renew={renew} top={top} onFailed={onFailed} />
        )
        break
      case 'audio':
        body = (
          <View style={[styles.page, { paddingTop: top }]}>
            <AudioFile
              fileId={file.fileId}
              name={file.name}
              uri={uri}
              renew={renew}
              onFailed={onFailed}
            />
          </View>
        )
        break
      case 'markdown':
        body = <MarkdownView uri={uri} top={top} onFailed={onFailed} />
        break
      case 'csv':
        body = <CsvView uri={uri} top={top} onFailed={onFailed} />
        break
      case 'archive':
        body = <ArchiveView uri={uri} top={top} onOpen={openEntry} />
        break
      default:
        body = <TextView name={file.name} uri={uri} top={top} onFailed={onFailed} />
    }
  }

  const shown = chrome || kind !== 'image'
  return (
    <View style={styles.screen}>
      <StatusBar hidden={!shown} />
      {body}
      {shown ? (
        <Animated.View
          entering={FadeIn.duration(150)}
          exiting={FadeOut.duration(150)}
          style={[styles.barBox, { height: barBottom }]}
        >
          <TopAppBar
            title={file.name}
            scrollY={solid}
            onBack={back}
            backLabel={t('nav.back')}
            center={
              <View>
                <Text
                  style={[type.titleM, styles.ink]}
                  numberOfLines={1}
                  accessibilityRole="header"
                  maxFontSizeMultiplier={1.4}
                >
                  {file.name}
                </Text>
                <Text
                  style={[type.bodyS, styles.muted]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.4}
                >
                  {where ? `${meta} · ${where}` : meta}
                </Text>
              </View>
            }
            actions={
              params.shown === '1' ? null : (
                <>
                  {actions.busy ? (
                    <View style={styles.busy}>
                      <LoadingIndicator size={24} contained={false} tint={color.primary} />
                    </View>
                  ) : (
                    <IconButton icon="share" label={t('file.share')} onPress={actions.share} />
                  )}
                  <MenuButton label={t('file.more')} items={menu} />
                </>
              )
            }
          />
        </Animated.View>
      ) : null}
      {older && shown ? (
        <View
          style={[styles.older, { top: barBottom + space.sm }]}
          onLayout={(e) => setBannerHeight(e.nativeEvent.layout.height)}
        >
          <Banner
            tone="info"
            icon="history"
            onDismiss={() => setOlderGone(true)}
            dismissLabel={t('file.dismiss')}
          >
            {t('file.olderVersion', {
              old: older.copy ? format.dayMonth(Date.parse(older.copy)) : t('file.earlier'),
              new: format.dayMonth(Date.parse(older.now)),
            })}
          </Banner>
        </View>
      ) : null}
    </View>
  )
}

function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>
}

/** Reading the file: the shape loader after 400 ms (a kept file is there before), then how far. */
function Opening({ progress }: { progress: number | null }) {
  const { t } = useTranslation()
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 400)
    return () => clearTimeout(timer)
  }, [])
  return (
    <View style={styles.centered} accessible accessibilityLabel={t('file.loading')}>
      {late ? (
        <>
          <LoadingIndicator />
          {progress !== null && progress > 0 ? (
            <Text style={[type.labelL, styles.muted]}>{`${Math.round(progress * 100)} %`}</Text>
          ) : null}
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surfaceContainerLowest },
  page: { flex: 1, backgroundColor: color.surface },
  barBox: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    paddingHorizontal: space.xl,
  },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  busy: { width: 40, alignItems: 'center' },
  older: { position: 'absolute', left: space.lg, right: space.lg, zIndex: 11 },
})
