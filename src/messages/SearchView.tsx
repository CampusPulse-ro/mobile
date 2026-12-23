import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { IconButton } from '@/components/Button'
import { SectionTitle } from '@/components/List'
import { LoadingIndicator } from '@/components/Shape'
import { Text } from '@/components/Text'
import { color, space, type } from '@/theme'

import { usePeople, type Conversation, type Person } from './api'
import { ConversationRows, PeopleRows } from './ConversationRows'
import { otherOf, useConversationName } from './model'

/** Letters only, no diacritics, lower case: "Ionescu" finds "ionescu". */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * Android's full-screen search over messages: `search` looks in the loaded conversations and among
 * the people who share a course with the student; `new` (New message) only among the people,
 * teaching staff first. A choice opens its conversation; Back closes the search.
 */
export function MessageSearch({
  mode,
  conversations,
  now,
  onClose,
  onConversation,
  onPerson,
}: {
  mode: 'search' | 'new' | null
  conversations: Conversation[]
  now: number
  onClose: () => void
  onConversation: (conversation: Conversation) => void
  onPerson: (person: Person) => void
}) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const nameOf = useConversationName()
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  // The last one stays while the view fades out.
  const [shown, setShown] = useState<'search' | 'new'>('search')
  if (mode && mode !== shown) setShown(mode)
  const field = useRef<TextInput>(null)
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 200)
    return () => clearTimeout(timer)
  }, [text])
  const people = usePeople(query, { enabled: mode !== null })
  const asked = query.length >= 2

  const q = plain(query)
  const talks =
    shown === 'search' && q
      ? conversations.filter((c) => plain(`${nameOf(c)} ${c.lastMessage?.text ?? ''}`).includes(q))
      : []
  const known = new Set(
    shown === 'search' ? talks.flatMap((c) => otherOf(c)?.id ?? []) : ([] as string[]),
  )
  const found = asked ? (people.data ?? []).filter((person) => !known.has(person.id)) : []
  const staff = found.filter((p) => p.staffIn.length > 0)
  const students = found.filter((p) => p.staffIn.length === 0)
  const pick = (go: () => void) => {
    onClose()
    setText('')
    go()
  }
  const title = shown === 'new' ? t('msg.pick.search') : t('msg.search')

  return (
    <Modal
      visible={mode !== null}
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
            placeholder={title}
            placeholderTextColor={color.onSurfaceVariant}
            accessibilityLabel={title}
            returnKeyType="search"
            autoCorrect={false}
            selectionColor={color.primary}
            cursorColor={color.primary}
            style={[type.bodyL, styles.input]}
          />
          {people.isFetching ? (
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
          {talks.length > 0 ? (
            <View>
              <SectionTitle>{t('msg.title')}</SectionTitle>
              <ConversationRows
                items={talks}
                now={now}
                onOpen={(c) => pick(() => onConversation(c))}
              />
            </View>
          ) : null}
          {staff.length > 0 ? (
            <View>
              <SectionTitle>{t('msg.pick.staff')}</SectionTitle>
              <PeopleRows people={staff} onOpen={(p) => pick(() => onPerson(p))} />
            </View>
          ) : null}
          {students.length > 0 ? (
            <View>
              <SectionTitle>{t('msg.pick.students')}</SectionTitle>
              <PeopleRows people={students} onOpen={(p) => pick(() => onPerson(p))} />
            </View>
          ) : null}
          {!asked ? (
            <Text style={[type.bodyL, styles.muted]}>{t('msg.pick.hint')}</Text>
          ) : people.isError ? (
            <Text style={[type.bodyL, styles.error]}>{t('msg.pick.failed')}</Text>
          ) : people.isSuccess && talks.length + found.length === 0 ? (
            <Text style={[type.bodyL, styles.muted]}>
              {t(shown === 'new' ? 'msg.pick.none' : 'msg.noMatch', { q: query })}
            </Text>
          ) : null}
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
  results: { paddingHorizontal: space.lg, gap: space.sm },
  muted: { color: color.onSurfaceVariant, padding: space.lg },
  error: { color: color.error, padding: space.lg },
})
