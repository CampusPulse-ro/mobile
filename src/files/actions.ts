import * as Sharing from 'expo-sharing'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useSnackbar } from '@/components/Snackbar'
import { device } from '@/device'

import { mimeOf } from './kinds'
import { keptCopy, type FileRef } from './store'
import { fetchFile } from './useFileSource'

/** The native module's error code, when it threw one (`ERR_NO_APP`, `ERR_UNSUPPORTED`). */
const codeOf = (error: unknown) => (error as { code?: string } | null)?.code ?? null

/**
 * A file's three ways off the app (`mobile-d/04` §4.4), kept apart because Android users expect
 * each: **Share** (the share sheet, with the file's real name and type), **Open with…** (Android's
 * chooser of the apps that open it) and **Save to Downloads** (Downloads/CampusPulse, then Open).
 * Each works on the phone's copy: the one the viewer has, the kept one, or one read now.
 */
export function useFileActions(
  ref: FileRef,
  ready: string | null,
  /** Not a Campus Virtual file (a zip's entry): only the copy on screen can be used. */
  { local = false }: { local?: boolean } = {},
) {
  const { t } = useTranslation()
  const snackbar = useSnackbar()
  const [busy, setBusy] = useState(false)
  const mime = mimeOf(ref.name, ref.mimeType)

  const copy = async () => {
    if (ready) return ready
    if (local) throw new Error('not ready')
    return keptCopy(ref.fileId)?.uri ?? (await fetchFile(ref)).uri
  }

  const run = (action: (uri: string) => Promise<void>) => async () => {
    if (busy) return
    setBusy(true)
    let uri: string
    try {
      uri = await copy()
    } catch {
      snackbar(t('file.notReady'))
      setBusy(false)
      return
    }
    try {
      await action(uri)
    } catch (error) {
      const code = codeOf(error)
      snackbar(code === 'ERR_NO_APP' ? t('file.noApp') : t('file.actionFailed'))
    } finally {
      setBusy(false)
    }
  }

  const share = (uri: string) => Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: ref.name })

  const openWith = (uri: string) =>
    device ? device.openWith(uri, mime, t('file.openWithTitle')) : share(uri)

  const saveToDownloads = async (uri: string) => {
    if (!device) return share(uri)
    try {
      const saved = await device.saveToDownloads(uri, ref.name, mime)
      snackbar(t('file.savedToDownloads'), {
        label: t('file.open'),
        onPress: () =>
          void device?.openWith(saved, mime, t('file.openWithTitle')).catch(() => {
            snackbar(t('file.noApp'))
          }),
      })
    } catch (error) {
      // Android 9 and older have no Downloads collection to write to: the share sheet instead.
      if (codeOf(error) === 'ERR_UNSUPPORTED') return share(uri)
      throw error
    }
  }

  return {
    busy,
    share: run(share),
    openWith: run(openWith),
    saveToDownloads: run(saveToDownloads),
  }
}
