import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { useStage } from '@/activity/assign/staging'
import { Icon } from '@/components/Icon'
import { List, ListItem } from '@/components/List'
import { Text } from '@/components/Text'
import { useFileLinks } from '@/files/links'
import { color, space, type } from '@/theme'

import type { Conversation, Person } from './api'
import { ChatAvatar } from './ChatAvatar'
import {
  chatKeyOf,
  otherOf,
  useContextLine,
  useConversationName,
  usePersonLine,
  useRowTime,
} from './model'
import { useOutbox } from './outbox'

/** Conversations as rows: a tap opens one, a long press offers what can be done with it. */
export function ConversationRows({
  items,
  now,
  onOpen,
  onOptions,
}: {
  items: Conversation[]
  now: number
  onOpen: (conversation: Conversation) => void
  onOptions?: (conversation: Conversation) => void
}) {
  const photoOf = (c: Conversation) => c.photo ?? otherOf(c)?.photo ?? null
  const photos = useFileLinks(items.flatMap((c) => photoOf(c)?.fileId ?? []))
  return (
    <List>
      {items.map((c) => (
        <Row
          key={c.id}
          conversation={c}
          now={now}
          url={photos.get(photoOf(c)?.fileId ?? '')}
          fileId={photoOf(c)?.fileId}
          onOpen={() => onOpen(c)}
          onOptions={onOptions ? () => onOptions(c) : undefined}
        />
      ))}
    </List>
  )
}

function Row({
  conversation: c,
  now,
  url,
  fileId,
  onOpen,
  onOptions,
}: {
  conversation: Conversation
  now: number
  url?: string
  fileId?: string
  onOpen: () => void
  onOptions?: () => void
}) {
  const { t } = useTranslation()
  const nameOf = useConversationName()
  const contextOf = useContextLine()
  const rowTime = useRowTime()
  const key = chatKeyOf(c)
  const waiting = useOutbox(key)
  const draft = useStage(`chat-${key}`).text?.trim()
  const other = otherOf(c)
  const name = nameOf(c)
  const context = c.kind === 'self' ? null : contextOf(c)
  const at = c.lastMessage?.sentAt ? Date.parse(c.lastMessage.sentAt) : null
  const when = at ? rowTime(at, now) : null
  // What the student left unfinished comes before what was said last.
  const failed = waiting.find((p) => p.state === 'failed')
  const line = failed
    ? t('msg.notSentRow', { text: failed.text })
    : waiting.length > 0
      ? t('msg.youPrefix', { text: waiting[waiting.length - 1].text })
      : draft
        ? t('msg.draft', { text: draft })
        : c.lastMessage
          ? c.lastMessage.own
            ? t('msg.youPrefix', { text: c.lastMessage.text })
            : c.lastMessage.text
          : t('msg.noMessages')
  const unread = c.unread > 0
  return (
    <ListItem
      three
      leading={
        <ChatAvatar
          name={name}
          kind={c.kind}
          url={url}
          fileId={fileId}
          online={other?.online === true}
        />
      }
      headline={
        <Text style={[type.bodyL, styles.ink, unread && styles.strong]} numberOfLines={1}>
          {name}
        </Text>
      }
      supporting={
        <>
          {context ? (
            <Text style={[type.bodyS, styles.muted]} numberOfLines={1}>
              {context}
            </Text>
          ) : null}
          <Text
            style={[
              type.bodyM,
              failed ? styles.failed : unread ? styles.ink : styles.muted,
              draft && !failed && styles.draft,
            ]}
            numberOfLines={1}
          >
            {line.replace(/\s+/g, ' ')}
          </Text>
        </>
      }
      trailing={
        <View style={styles.trail}>
          {when ? <Text style={[type.labelM, styles.muted]}>{when}</Text> : null}
          <View style={styles.marks}>
            {c.muted ? (
              <Icon name="notificationsOff" size={16} color={color.onSurfaceVariant} />
            ) : null}
            {unread ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText} maxFontSizeMultiplier={1.3}>
                  {c.unread > 99 ? '99+' : String(c.unread)}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      }
      accessibilityLabel={[
        name,
        context,
        other?.online ? t('person.online') : null,
        unread ? t('msg.unreadCount', { count: c.unread }) : null,
        c.muted ? t('msg.mutedShort') : null,
        line,
        when,
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={onOptions ? t('msg.optionsHint') : undefined}
      onPress={onOpen}
      onLongPress={onOptions}
    />
  )
}

/** People as rows, each saying whether Campus Virtual takes a message to them. */
export function PeopleRows({
  people,
  onOpen,
}: {
  people: Person[]
  onOpen: (person: Person) => void
}) {
  const { t } = useTranslation()
  const personLine = usePersonLine()
  const photos = useFileLinks(people.flatMap((p) => (p.photo ? [p.photo.fileId] : [])))
  return (
    <List>
      {people.map((person) => {
        const reach = person.blocked
          ? t('msg.pick.blocked')
          : person.requiresContact && !person.isContact
            ? t('msg.pick.contactsOnly')
            : !person.canMessage
              ? t('msg.pick.cant')
              : null
        const about = [personLine(person), person.online ? t('person.online') : null, reach]
          .filter(Boolean)
          .join(' · ')
        return (
          <ListItem
            key={person.id}
            leading={
              <ChatAvatar
                name={person.fullName}
                url={person.photo ? photos.get(person.photo.fileId) : undefined}
                fileId={person.photo?.fileId}
                online={person.online === true}
              />
            }
            headline={person.fullName}
            supporting={about || undefined}
            onPress={() => onOpen(person)}
          />
        )
      })}
    </List>
  )
}

const styles = StyleSheet.create({
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  strong: { fontFamily: 'RobotoFlex-SemiBold' },
  failed: { color: color.error },
  draft: { color: color.primary },
  trail: { alignItems: 'flex-end', gap: 4 },
  marks: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 20 },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: space.xs,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.primary,
  },
  badgeText: { ...type.labelM, color: color.onPrimary, lineHeight: 20 },
})
