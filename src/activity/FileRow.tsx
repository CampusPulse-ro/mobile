import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { IconName } from '@/components/Icon'
import { ListItem } from '@/components/List'
import { FILE_TYPE_ICON, fileTypeOf } from '@/courses/model'
import { useOpenFile } from '@/files/open'

import { extensionOf } from './checks'
import { useAssignmentText } from './text'

/** The icon for a file by its extension (the web's FILE_ICON, the kinds the app has icons for). */
export function fileIcon(name: string): IconName {
  switch (extensionOf(name)) {
    case '.pdf':
    case '.doc':
    case '.docx':
    case '.odt':
    case '.txt':
    case '.rtf':
      return 'description'
    default:
      return 'attachFile'
  }
}

/**
 * One of the student's Campus Virtual files (an instruction, a submitted file): its type, name
 * and size; a tap opens it in the app's viewer (`/file/[fileId]`). A file without an id (the API
 * couldn't name it) is only listed.
 */
export function FileRow({
  name,
  bytes,
  fileId,
  mimeType = null,
  modifiedAt = null,
  cvUrl,
  courseId,
  trailing,
  supporting,
}: {
  name: string
  bytes: number | null
  fileId: string | null | undefined
  mimeType?: string | null
  modifiedAt?: string | null
  /** Its activity's page on Campus Virtual, for the viewer's menu. */
  cvUrl?: string | null
  /** Its course: a file saved from the viewer counts under it. */
  courseId?: number | null
  trailing?: ReactNode
  supporting?: string
}) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const openFile = useOpenFile()
  return (
    <ListItem
      icon={FILE_TYPE_ICON[fileTypeOf(name, mimeType)]}
      headline={name}
      supporting={supporting ?? (bytes !== null ? text.size(bytes) : undefined)}
      trailing={trailing ?? undefined}
      onPress={
        fileId
          ? () => openFile({ fileId, name, mimeType, size: bytes, modifiedAt }, cvUrl, courseId)
          : undefined
      }
      accessibilityRole={fileId ? 'button' : 'none'}
      accessibilityHint={fileId ? t('assignments.detail.openFile') : undefined}
    />
  )
}
