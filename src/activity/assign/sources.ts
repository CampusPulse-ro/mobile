/**
 * Where a hand-in's files come from on the phone (`mobile-d/04` §4.6, "Adding files"): Google's
 * document scanner (one PDF), the camera, the photo picker (several at once) and the file picker
 * (several, any type, so a wrong type can be offered a conversion). Each gives files to copy into
 * the stage; none of them needs a storage permission.
 */
import { Directory, File, Paths } from 'expo-file-system'
import * as ImagePicker from 'expo-image-picker'

import { device } from '@/device'

import { pickFiles } from '../pickFiles'
import { addFiles, type Picked, type StagedFile } from './staging'

export type Source = 'scan' | 'camera' | 'photos' | 'files'

export type SourceResult =
  | { kind: 'picked'; files: Picked[] }
  | { kind: 'cancelled' }
  /** This app build can't (no scanner module, no camera access given). */
  | { kind: 'unavailable' }
  | { kind: 'denied' }
  | { kind: 'failed' }

/** "Scan 8 Dec 14.32.pdf": a name that says what it is and when. */
function stamped(prefix: string, ext: string): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${prefix} ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}.${pad(now.getSeconds())}.${ext}`
}

/** A gallery photo keeps its name; the camera's (a random cache name) gets "Photo <when>.jpg". */
const imageName = (
  asset: ImagePicker.ImagePickerAsset,
  index: number,
  prefix: string,
  own = true,
) =>
  (own && asset.fileName) ||
  stamped(
    index > 0 ? `${prefix} ${index + 1}` : prefix,
    (asset.mimeType?.split('/')[1] ?? 'jpg').replace('jpeg', 'jpg'),
  )

/**
 * Which stage a photo from the camera or the gallery is for, while their page is open: Android may
 * end the app meanwhile (low memory, a one-time permission running out), and the result then comes
 * back to a new start (`recoverPicked`).
 */
const pendingFile = () => new File(new Directory(Paths.document, 'staging'), 'pending.json')

function setPending(key: string | null) {
  try {
    const file = pendingFile()
    if (key === null) {
      if (file.exists) file.delete()
      return
    }
    file.parentDirectory.create({ intermediates: true, idempotent: true })
    file.write(JSON.stringify({ key }))
  } catch {
    // the result just won't be recovered
  }
}

/**
 * A photo picked or taken while the app was ended: added to its stage when that assignment opens
 * again. Returns the rows it added.
 */
export async function recoverPicked(key: string, names: { photo: string }): Promise<StagedFile[]> {
  try {
    const file = pendingFile()
    if (!file.exists || (JSON.parse(file.textSync()) as { key?: string }).key !== key) return []
    setPending(null)
    const result = await ImagePicker.getPendingResultAsync()
    if (!result || !('assets' in result) || result.canceled || !result.assets) return []
    return addFiles(
      key,
      result.assets.map((asset, i) => ({
        uri: asset.uri,
        name: imageName(asset, i, names.photo, false),
        mimeType: asset.mimeType ?? 'image/jpeg',
      })),
    )
  } catch {
    return []
  }
}

export async function pickFrom(
  source: Source,
  names: { scan: string; photo: string },
  key: string,
): Promise<SourceResult> {
  try {
    switch (source) {
      case 'scan': {
        if (!device) return { kind: 'unavailable' }
        const result = await device.scanDocument(30)
        if (result.canceled || !result.pdf) return { kind: 'cancelled' }
        return {
          kind: 'picked',
          files: [
            { uri: result.pdf.uri, name: stamped(names.scan, 'pdf'), mimeType: 'application/pdf' },
          ],
        }
      }
      case 'camera': {
        const permission = await ImagePicker.requestCameraPermissionsAsync()
        if (!permission.granted) return { kind: 'denied' }
        setPending(key)
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 })
        setPending(null)
        if (result.canceled) return { kind: 'cancelled' }
        return {
          kind: 'picked',
          files: result.assets.map((asset, i) => ({
            uri: asset.uri,
            name: imageName(asset, i, names.photo, false),
            mimeType: asset.mimeType ?? 'image/jpeg',
          })),
        }
      }
      case 'photos': {
        // Android's photo picker: no storage permission.
        setPending(key)
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          quality: 1,
        })
        setPending(null)
        if (result.canceled) return { kind: 'cancelled' }
        return {
          kind: 'picked',
          files: result.assets.map((asset, i) => ({
            uri: asset.uri,
            name: imageName(asset, i, names.photo),
            mimeType: asset.mimeType ?? 'image/jpeg',
          })),
        }
      }
      case 'files': {
        const result = await pickFiles()
        if (result.kind !== 'picked') return result
        return {
          kind: 'picked',
          files: result.files.map((f) => ({ uri: f.uri, name: f.name, mimeType: f.mimeType })),
        }
      }
    }
  } catch {
    return { kind: 'failed' }
  }
}
