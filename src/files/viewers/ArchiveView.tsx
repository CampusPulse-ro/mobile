import { File } from 'expo-file-system'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, View } from 'react-native'

import { useAssignmentText } from '@/activity/text'
import { Icon } from '@/components/Icon'
import { List, ListItem } from '@/components/List'
import { LoadingIndicator } from '@/components/Shape'
import { Text } from '@/components/Text'
import { FILE_TYPE_ICON, fileTypeOf } from '@/courses/model'
import { color, space, type } from '@/theme'

import { listZip, shownEntries, ZIP_LIMIT, ZipError, type ZipEntry } from '../zip'

interface Folder {
  name: string
  path: string
  folders: Map<string, Folder>
  files: ZipEntry[]
}

/** The entries as folders and files, the way the zip nests them. */
function treeOf(entries: ZipEntry[]): Folder {
  const root: Folder = { name: '', path: '', folders: new Map(), files: [] }
  for (const entry of entries) {
    const parts = entry.path.split('/')
    let folder = root
    for (const part of parts.slice(0, -1)) {
      let next = folder.folders.get(part)
      if (!next) {
        next = {
          name: part,
          path: folder.path ? `${folder.path}/${part}` : part,
          folders: new Map(),
          files: [],
        }
        folder.folders.set(part, next)
      }
      folder = next
    }
    folder.files.push(entry)
  }
  return root
}

const baseName = (path: string) => path.split('/').pop() ?? path

/**
 * A zip's contents (`mobile-d/04` §4.2, the web's `ArchiveView`): folders that open and close (the
 * top ones open), each file with its type and size; one opens in its own viewer. Encrypted files
 * and archives the phone can't read say so; the bar's menu opens the zip with another app. A zip
 * inside it opens the same way, taken out first.
 */
export function ArchiveView({
  uri,
  top,
  onOpen,
}: {
  uri: string
  top: number
  onOpen: (path: string) => void
}) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const [listing, setListing] = useState<ZipEntry[] | ZipError['reason'] | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const file = new File(uri)
        if (file.size > ZIP_LIMIT) throw new ZipError('tooBig')
        const entries = shownEntries(listZip(await file.bytes()))
        if (!live) return
        setListing(entries)
        // A zip with one top folder opens it.
        const tops = new Set(entries.map((e) => e.path.split('/')[0]))
        if (tops.size === 1) setOpen(new Set(tops))
      } catch (error) {
        if (live) setListing(error instanceof ZipError ? error.reason : 'notZip')
      }
    })()
    return () => {
      live = false
    }
  }, [uri])

  if (listing === null)
    return (
      <View style={[styles.canvas, styles.center]}>
        <LoadingIndicator />
      </View>
    )
  if (typeof listing === 'string')
    return (
      <View style={[styles.canvas, styles.center, styles.pad]}>
        <Text style={[type.bodyL, styles.muted, styles.centerText]}>
          {listing === 'tooBig' ? t('file.zipTooBig') : t('file.zipUnsupported')}
        </Text>
      </View>
    )

  const toggle = (path: string) =>
    setOpen((now) => {
      const next = new Set(now)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })

  const rows: ReactNode[] = []
  const walk = (folder: Folder, depth: number) => {
    for (const sub of [...folder.folders.values()].sort((a, b) => a.name.localeCompare(b.name))) {
      const isOpen = open.has(sub.path)
      rows.push(
        <View key={`d:${sub.path}`} style={{ paddingLeft: depth * space.lg }}>
          <ListItem
            leading={
              <Icon name={isOpen ? 'keyboardArrowDown' : 'folder'} color={color.onSurfaceVariant} />
            }
            headline={sub.name}
            accessibilityLabel={sub.name}
            onPress={() => toggle(sub.path)}
          />
        </View>,
      )
      if (isOpen) walk(sub, depth + 1)
    }
    for (const entry of folder.files.sort((a, b) => a.path.localeCompare(b.path))) {
      const name = baseName(entry.path)
      rows.push(
        <View key={`f:${entry.path}`} style={{ paddingLeft: depth * space.lg }}>
          <ListItem
            icon={entry.encrypted ? 'lock' : FILE_TYPE_ICON[fileTypeOf(name)]}
            headline={name}
            supporting={entry.encrypted ? t('file.protected') : text.size(entry.size)}
            past={entry.encrypted}
            onPress={entry.encrypted ? undefined : () => onOpen(entry.path)}
          />
        </View>,
      )
    }
  }
  walk(treeOf(listing), 0)

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.content, { paddingTop: top + space.lg }]}
    >
      <Text style={[type.labelL, styles.muted, styles.count]}>
        {t('file.zipFiles', { count: listing.length })}
      </Text>
      <List>{rows}</List>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  canvas: { flex: 1, backgroundColor: color.surface },
  page: { flex: 1, backgroundColor: color.surface },
  center: { alignItems: 'center', justifyContent: 'center' },
  pad: { paddingHorizontal: space.xl },
  centerText: { textAlign: 'center' },
  content: { gap: space.sm, paddingHorizontal: space.lg, paddingBottom: 120 },
  count: { paddingHorizontal: 4 },
  muted: { color: color.onSurfaceVariant },
})
