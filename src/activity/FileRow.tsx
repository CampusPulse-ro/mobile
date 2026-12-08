import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { fileLink } from '@/campusVirtual/api'
import type { IconName } from '@/components/Icon'
import { ListItem } from '@/components/List'
import { openLink } from '@/components/openLink'
import { LoadingIndicator } from '@/components/Shape'
import { useSnackbar } from '@/components/Snackbar'
import { color } from '@/theme'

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
 * One of the student's Campus Virtual files (an instruction, a submitted file): name and size; a
 * tap opens it in the browser through a short-lived link the API signs. A file without an id
 * (the API couldn't name it) is only listed.
 */
export function FileRow({
  name,
  bytes,
  fileId,
  trailing,
  supporting,
}: {
  name: string
  bytes: number | null
  fileId: string | null | undefined
  trailing?: ReactNode
  supporting?: string
}) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const snackbar = useSnackbar()
  const [opening, setOpening] = useState(false)
  const open = async () => {
    if (!fileId || opening) return
    setOpening(true)
    try {
      openLink(await fileLink(fileId))
    } catch {
      snackbar(t('activity.fileFailed'))
    } finally {
      setOpening(false)
    }
  }
  return (
    <ListItem
      icon={fileIcon(name)}
      headline={name}
      supporting={supporting ?? (bytes !== null ? text.size(bytes) : undefined)}
      trailing={
        opening ? (
          <LoadingIndicator size={24} contained={false} tint={color.primary} />
        ) : (
          (trailing ?? undefined)
        )
      }
      onPress={fileId ? () => void open() : undefined}
      accessibilityRole={fileId ? 'link' : 'none'}
      accessibilityHint={fileId ? t('assignments.detail.openFile') : undefined}
    />
  )
}
