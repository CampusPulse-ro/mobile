import { useRouter } from 'expo-router'

import { useSecure } from '@/components/secure'

import type { FileRef } from './store'

/** What the viewer's address carries: the file's ref, and its activity's page on Campus Virtual. */
export type FileParams = {
  fileId: string
  name?: string
  mime?: string
  size?: string
  modified?: string
  cv?: string
  /** The course it belongs to: a file saved from here counts under it in Storage. */
  course?: string
  /** A file inside a zip: its path there, the zip's copy on the phone, and the zip's name. */
  entry?: string
  src?: string
  zip?: string
  /** `1`: `src` is a file staged on the phone for a hand-in, shown as it is. */
  local?: string
  /** `1`: only shown, nothing to share or save it with (a quiz's secure window). */
  shown?: string
}

export function fileParams(
  file: FileRef,
  cvUrl?: string | null,
  courseId?: number | null,
): FileParams {
  const params: FileParams = { fileId: file.fileId, name: file.name }
  if (file.mimeType) params.mime = file.mimeType
  if (file.size !== null) params.size = String(file.size)
  if (file.modifiedAt) params.modified = file.modifiedAt
  if (cvUrl) params.cv = cvUrl
  if (courseId) params.course = String(courseId)
  return params
}

/** Opens a Campus Virtual file in the app's viewer (`/file/[fileId]`). */
export function useOpenFile() {
  const router = useRouter()
  const secure = useSecure()
  return (file: FileRef, cvUrl?: string | null, courseId?: number | null) =>
    router.push({
      pathname: '/file/[fileId]',
      params: secure
        ? { ...fileParams(file, null, courseId), shown: '1' }
        : fileParams(file, cvUrl, courseId),
    })
}
