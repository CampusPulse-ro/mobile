import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Linking, StyleSheet, View } from 'react-native'

import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { List, ListItem, SectionTitle } from '@/components/List'
import { Sheet, SheetScrollView } from '@/components/Sheet'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { usePerson } from '@/courses/api'
import { useFileLinks } from '@/files/links'
import { color, space, type } from '@/theme'

import type { Conversation, Person } from './api'
import { ChatAvatar } from './ChatAvatar'
import { useConversationName, usePersonLine } from './model'

/** Who is in a conversation: a group's members, or the person (their address, courses in common). */
export function PeopleSheet({
  open,
  conversation,
  other,
  onClose,
}: {
  open: boolean
  conversation: Conversation | null
  other: Person | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <Sheet
      open={open}
      onClose={onClose}
      closeLabel={t('common.close')}
      tall={conversation?.kind === 'group'}
    >
      {conversation?.kind === 'group' ? (
        <Members conversation={conversation} />
      ) : other ? (
        <About person={other} onClose={onClose} />
      ) : null}
    </Sheet>
  )
}

function Members({ conversation }: { conversation: Conversation }) {
  const { t } = useTranslation()
  const personLine = usePersonLine()
  const nameOf = useConversationName()
  const { members, memberCount } = conversation
  const photos = useFileLinks(members.flatMap((m) => (m.photo ? [m.photo.fileId] : [])))
  // The student is one of them, and Moodle leaves them out of the list.
  const more = memberCount - members.length - 1
  return (
    <SheetScrollView contentContainerStyle={styles.body}>
      <View>
        <Text style={[type.headlineS, styles.ink]} accessibilityRole="header">
          {nameOf(conversation)}
        </Text>
        <Text style={[type.bodyM, styles.muted]}>{t('msg.members', { count: memberCount })}</Text>
      </View>
      <List>
        {members.map((member) => (
          <ListItem
            key={member.id}
            leading={
              <ChatAvatar
                name={member.fullName}
                url={member.photo ? photos.get(member.photo.fileId) : undefined}
                fileId={member.photo?.fileId}
              />
            }
            headline={member.fullName}
            supporting={personLine(member) ?? undefined}
          />
        ))}
      </List>
      {more > 0 ? (
        <Text style={[type.bodyM, styles.muted]}>{t('msg.membersMore', { count: more })}</Text>
      ) : null}
      <TextOnly />
    </SheetScrollView>
  )
}

function About({ person, onClose }: { person: Person; onClose: () => void }) {
  const { t } = useTranslation()
  const router = useRouter()
  const personLine = usePersonLine()
  const query = usePerson(Number(person.id))
  const detail = query.data
  const photos = useFileLinks(person.photo ? [person.photo.fileId] : [])
  return (
    <View style={styles.body}>
      <View style={styles.head}>
        <ChatAvatar
          name={person.fullName}
          url={person.photo ? photos.get(person.photo.fileId) : undefined}
          fileId={person.photo?.fileId}
          size={64}
        />
        <View style={styles.flex}>
          <Text style={[type.headlineS, styles.ink]} accessibilityRole="header">
            {person.fullName}
          </Text>
          {personLine(person) ? (
            <Text style={[type.bodyM, styles.muted]}>{personLine(person)}</Text>
          ) : null}
          {person.online ? (
            <Text style={[type.bodyM, styles.online]}>{t('person.online')}</Text>
          ) : null}
        </View>
      </View>
      {query.isPending ? (
        <Skeleton style={styles.skeleton} />
      ) : detail?.email ? (
        <View style={styles.start}>
          <Button
            label={t('person.email')}
            icon="mail"
            variant="tonal"
            accessibilityHint={t('person.emailTo', { name: person.fullName })}
            onPress={() => void Linking.openURL(`mailto:${detail.email}`).catch(() => undefined)}
          />
        </View>
      ) : null}
      {detail && detail.courses.length > 0 ? (
        <View>
          <SectionTitle>{t('msg.coursesInCommon')}</SectionTitle>
          <List>
            {detail.courses.map((course) => (
              <ListItem
                key={course.courseId}
                icon="menuBook"
                headline={course.fullName}
                chevron
                onPress={() => {
                  onClose()
                  router.navigate({
                    pathname: '/courses/[courseId]',
                    params: { courseId: String(course.courseId) },
                  })
                }}
              />
            ))}
          </List>
        </View>
      ) : null}
      <TextOnly />
    </View>
  )
}

/** What Campus Virtual's messages can't carry, and where a file for a teacher goes instead. */
function TextOnly() {
  const { t } = useTranslation()
  return (
    <View style={styles.note}>
      <Icon name="info" size={16} color={color.onSurfaceVariant} />
      <Text style={[type.bodyS, styles.muted, styles.flex]}>{t('msg.textOnlyMore')}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  body: { gap: space.lg, paddingHorizontal: space.xl, paddingBottom: space.xl },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  flex: { flex: 1 },
  start: { flexDirection: 'row' },
  note: { flexDirection: 'row', gap: space.sm },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  online: { color: color.success },
  skeleton: { height: 40, width: 120, borderRadius: 20 },
})
