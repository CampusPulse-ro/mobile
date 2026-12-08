import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { extensionOf } from '@/activity/checks'
import { htmlToText, moodleText } from '@/activity/html'
import { DATE_WORDS, useKindLabel } from '@/activity/parts'
import { useAssignmentText } from '@/activity/text'
import { fileLink } from '@/campusVirtual/api'
import { Icon } from '@/components/Icon'
import { ListItem } from '@/components/List'
import { openLink } from '@/components/openLink'
import { LoadingIndicator } from '@/components/Shape'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { useDueLabel, useRelativeDue } from '@/i18n/due'
import { color, radius, space, type } from '@/theme'
import { useNow } from '@/timetable/classes'

import type { Item } from './api'
import { fileTypeOf, FILE_TYPE_ICON, kindIcon, linkPlace } from './model'

/** "Due:" → "Due": Moodle's own date labels end with a colon. */
const cleanLabel = (label: string) => moodleText(label).replace(/[:：]\s*$/, '')

/**
 * One item of a course page (the web's `ItemRow`): its kind or file type, its name, and what to
 * know before opening it (a file's type and size, a link's place, the next date, why it's not
 * available yet). A file opens (through the API's signed link until the viewers come), a link in
 * the browser, an activity on its screen; a label is its text, in place.
 */
export function ItemRow({ item }: { item: Item }) {
  const { t } = useTranslation()
  const router = useRouter()
  const snackbar = useSnackbar()
  const kind = useKindLabel()
  const text = useAssignmentText()
  const relative = useRelativeDue()
  const dueLabel = useDueLabel()
  const now = useNow().getTime()
  const [opening, setOpening] = useState(false)

  if (item.modName === 'label') {
    const body = htmlToText(item.html ?? '')
    return body ? (
      <View style={styles.label}>
        <Text selectable style={[type.bodyM, styles.muted]}>
          {body}
        </Text>
      </View>
    ) : null
  }

  /** "Due in 3 days", "Closed Mon, 23:59"; Moodle's own label for a date the app has no word for. */
  const dateLine = (d: { label: string; at: string; kind?: string | null }) => {
    const at = Date.parse(d.at)
    const word = d.kind ? DATE_WORDS[d.kind] : undefined
    if (!word) return `${cleanLabel(d.label)}: ${dueLabel(at, now)}`
    return at > now
      ? t(`activity.future.${word}`, { when: relative(at, now) })
      : t(`activity.past.${word}`, { date: dueLabel(at, now) })
  }

  // A resource is its file: its type, size and icon.
  const file = item.modName === 'resource' && item.files.length === 1 ? item.files[0] : null
  const fileType = file ? fileTypeOf(file.name, file.mimeType) : null
  const date = item.dates.find((d) => Date.parse(d.at) > now) ?? item.dates[item.dates.length - 1]
  const supporting = !item.available
    ? item.restriction
      ? moodleText(item.restriction)
      : t('course.item.restricted')
    : file
      ? [
          extensionOf(file.name).slice(1).toUpperCase() || kind(item.modName),
          file.size !== null ? text.size(file.size) : null,
        ]
          .filter(Boolean)
          .join(', ')
      : item.link
        ? t('course.item.opensIn', { place: linkPlace(item.link) })
        : date
          ? dateLine(date)
          : kind(item.modName)

  const open = async () => {
    if (!item.available) return
    if (file) {
      if (opening) return
      setOpening(true)
      try {
        openLink(await fileLink(file.fileId))
      } catch {
        snackbar(t('activity.fileFailed'))
      } finally {
        setOpening(false)
      }
      return
    }
    if (item.link) {
      openLink(item.link.url)
      return
    }
    router.push({ pathname: '/activity/[cmid]', params: { cmid: String(item.cmid) } })
  }

  const trailing = opening ? (
    <LoadingIndicator size={24} contained={false} tint={color.primary} />
  ) : item.isNew ? (
    <View style={styles.new}>
      <Text style={[type.labelS, styles.newText]}>{t('course.new')}</Text>
    </View>
  ) : item.done ? (
    <Icon name="checkCircle" size={20} color={color.primary} />
  ) : item.link ? (
    <Icon name="openInNew" size={20} color={color.onSurfaceVariant} />
  ) : undefined

  return (
    <ListItem
      icon={
        item.available ? (fileType ? FILE_TYPE_ICON[fileType] : kindIcon(item.modName)) : 'lock'
      }
      headline={item.name}
      supporting={supporting}
      trailing={trailing}
      past={!item.available}
      onPress={item.available ? () => void open() : undefined}
      accessibilityRole={item.link || file ? 'link' : 'button'}
      accessibilityLabel={[
        item.name,
        file || supporting === kind(item.modName) ? null : kind(item.modName),
        supporting,
        item.isNew ? t('course.new') : null,
        item.done ? t('activity.completion.isDone') : null,
      ]
        .filter(Boolean)
        .join(', ')}
    />
  )
}

const styles = StyleSheet.create({
  label: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: color.surfaceContainerLow,
  },
  muted: { color: color.onSurfaceVariant },
  new: {
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: color.tertiaryContainer,
  },
  newText: { color: color.onTertiaryContainer },
})
