import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { fileLink } from '@/campusVirtual/api'
import { IconButton } from '@/components/Button'
import { List, ListItem, SectionTitle } from '@/components/List'
import { openLink } from '@/components/openLink'
import { LoadingIndicator } from '@/components/Shape'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { color, space, type } from '@/theme'

import { useSearch, type SearchResult } from './api'
import { fileTypeOf, FILE_TYPE_ICON, kindIcon } from './model'

/** Numbers each trip to a place on a course page, so going to the same result again goes there. */
let trips = 0

/**
 * Android's full-screen search (M3 search view) over every course, its sections, activities and
 * files: typed with the keyboard up, debounced 150 ms, the previous results kept while the next
 * load, grouped by course. A result opens in place; Back closes the search.
 */
export function CourseSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const snackbar = useSnackbar()
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const field = useRef<TextInput>(null)
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text), 150)
    return () => clearTimeout(timer)
  }, [text])
  const search = useSearch(query, { enabled: open })
  const results = query.trim().length >= 2 ? (search.data?.results ?? []) : []

  const groups = new Map<number, { name: string; items: SearchResult[] }>()
  for (const result of results) {
    const group = groups.get(result.courseId) ?? { name: result.courseName, items: [] }
    group.items.push(result)
    groups.set(result.courseId, group)
  }

  const go = async (result: SearchResult) => {
    if (result.kind === 'file' && result.fileId) {
      try {
        openLink(await fileLink(result.fileId))
      } catch {
        snackbar(t('activity.fileFailed'))
      }
      return
    }
    onClose()
    if (result.kind === 'activity' && result.cmid !== null) {
      router.push({ pathname: '/activity/[cmid]', params: { cmid: String(result.cmid) } })
    } else {
      // A section or a label: there, on its course's page (`n`: a new trip each time).
      const place =
        result.kind === 'section'
          ? { section: result.name, n: String(++trips) }
          : result.kind === 'label' && result.cmid !== null
            ? { at: String(result.cmid), n: String(++trips) }
            : {}
      router.navigate({
        pathname: '/courses/[courseId]',
        params: { courseId: String(result.courseId), ...place },
      })
    }
  }

  const iconOf = (result: SearchResult) =>
    result.kind === 'course'
      ? 'menuBook'
      : result.kind === 'section'
        ? 'viewAgenda'
        : result.kind === 'file'
          ? FILE_TYPE_ICON[fileTypeOf(result.name)]
          : kindIcon(result.modName ?? '')

  return (
    <Modal
      visible={open}
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      onShow={() => setTimeout(() => field.current?.focus(), 100)}
    >
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.bar}>
          <IconButton icon="arrowBack" label={t('nav.back')} onPress={onClose} />
          <TextInput
            ref={field}
            value={text}
            onChangeText={setText}
            placeholder={t('courses.search.placeholder')}
            placeholderTextColor={color.onSurfaceVariant}
            accessibilityLabel={t('courses.search.label')}
            returnKeyType="search"
            autoCorrect={false}
            selectionColor={color.primary}
            cursorColor={color.primary}
            style={[type.bodyL, styles.input]}
          />
          {search.isFetching ? (
            <LoadingIndicator size={24} contained={false} tint={color.primary} />
          ) : text ? (
            <IconButton
              icon="close"
              label={t('courses.search.clear')}
              onPress={() => setText('')}
            />
          ) : null}
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.results, { paddingBottom: insets.bottom + space.xl }]}
        >
          {query.trim().length >= 2 && search.isSuccess && results.length === 0 ? (
            <Text style={[type.bodyL, styles.muted]}>{t('courses.search.none', { q: query })}</Text>
          ) : null}
          {search.isError ? (
            <Text style={[type.bodyL, styles.error]}>{t('courses.search.failed')}</Text>
          ) : null}
          {[...groups.entries()].map(([courseId, group]) => (
            <View key={courseId}>
              <SectionTitle>{group.name}</SectionTitle>
              <List>
                {group.items.map((result, index) => (
                  <ListItem
                    key={`${result.kind}-${result.cmid ?? result.fileId ?? index}`}
                    icon={iconOf(result)}
                    headline={result.name}
                    supporting={result.excerpt ?? result.sectionName ?? undefined}
                    onPress={() => void go(result)}
                  />
                ))}
              </List>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surfaceContainerHigh },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: 72,
    paddingHorizontal: space.xs,
    paddingRight: space.md,
    borderBottomWidth: 1,
    borderBottomColor: color.outlineVariant,
  },
  input: { flex: 1, color: color.onSurface, paddingVertical: space.md },
  results: { paddingHorizontal: space.lg, gap: space.xs },
  muted: { color: color.onSurfaceVariant, padding: space.lg },
  error: { color: color.error, padding: space.lg },
})
