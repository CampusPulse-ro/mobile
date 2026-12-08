import { useRouter } from 'expo-router'

import type { FileRef } from './store'

/** What the viewer's address carries: the file's ref, and its activity's page on Campus Virtual. */
export type FileParams = {
  fileId: string
  name?: string
  mime?: string
  size?: string
  modified?: string
  cv?: string
}

export function fileParams(file: FileRef, cvUrl?: string | null): FileParams {
  const params: FileParams = { fileId: file.fileId, name: file.name }
  if (file.mimeType) params.mime = file.mimeType
  if (file.size !== null) params.size = String(file.size)
  if (file.modifiedAt) params.modified = file.modifiedAt
  if (cvUrl) params.cv = cvUrl
  return params
}

/** Opens a Campus Virtual file in the app's viewer (`/file/[fileId]`). */
export function useOpenFile() {
  const router = useRouter()
  return (file: FileRef, cvUrl?: string | null) =>
    router.push({ pathname: '/file/[fileId]', params: fileParams(file, cvUrl) })
}
