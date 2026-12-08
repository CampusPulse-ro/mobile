import { File } from 'expo-file-system'
import { zipSync } from 'fflate'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/Button'
import { useSnackbar } from '@/components/Snackbar'
import { device } from '@/device'

import { keptCopy, safeName, tempFor, type FileRef } from './store'
import { fetchFile } from './useFileSource'

/** Names inside the zip, each once ("notes.pdf", "notes (2).pdf"). */
function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name
  const dot = name.lastIndexOf('.')
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  for (let n = 2; ; n++) {
    const next = `${base} (${n})${ext}`
    if (!taken.has(next)) return next
  }
}

/**
 * **Download all** for a folder (`mobile-d/04` §4.4, the web's #110): its files read one by one
 * (the phone's copies when it has them), zipped on the phone, and saved to Downloads as
 * `<folder>.zip`, then Open. A file that can't be read stops it, saying which.
 */
export function DownloadAll({ name, files }: { name: string; files: FileRef[] }) {
  const { t } = useTranslation()
  const snackbar = useSnackbar()
  const [done, setDone] = useState<number | null>(null)

  const run = async () => {
    if (done !== null || !device) return
    setDone(0)
    let zip: File | null = null
    try {
      const parts: Record<string, Uint8Array> = {}
      const taken = new Set<string>()
      for (const [i, file] of files.entries()) {
        let uri: string
        try {
          uri = keptCopy(file.fileId, { open: false })?.uri ?? (await fetchFile(file)).uri
        } catch {
          snackbar(t('file.zipFailedFile', { name: file.name }))
          return
        }
        const entry = uniqueName(safeName(file.name), taken)
        taken.add(entry)
        parts[entry] = await new File(uri).bytes()
        setDone(i + 1)
      }
      // Stored, not compressed again: course files are mostly PDFs and images already.
      const bytes = zipSync(parts, { level: 0 })
      zip = tempFor({ fileId: 'folder', name, mimeType: null, size: null, modifiedAt: null })
      zip.write(bytes)
      const saved = await device.saveToDownloads(
        zip.uri,
        `${safeName(name)}.zip`,
        'application/zip',
      )
      snackbar(t('file.savedToDownloads'), {
        label: t('file.open'),
        onPress: () =>
          void device
            ?.openWith(saved, 'application/zip', t('file.openWithTitle'))
            .catch(() => snackbar(t('file.noApp'))),
      })
    } catch {
      snackbar(t('file.zipFailed'))
    } finally {
      if (zip?.exists) zip.delete()
      setDone(null)
    }
  }

  if (!device || files.length < 2) return null
  return (
    <Button
      label={
        done === null
          ? t('file.downloadAll')
          : t('file.zipping', { done: Math.min(done + 1, files.length), count: files.length })
      }
      icon="folderZip"
      variant="tonal"
      loading={done !== null}
      onPress={() => void run()}
    />
  )
}
