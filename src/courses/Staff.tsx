import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Linking, ScrollView, StyleSheet, View } from 'react-native'

import { initialsOf } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { List, ListItem, SectionTitle } from '@/components/List'
import { openLink } from '@/components/openLink'
import { ShapeBadge } from '@/components/Shape'
import { Sheet } from '@/components/Sheet'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { color, space, type } from '@/theme'

import { usePerson, type StaffMember } from './api'

/** "Lecture, lab" from the roles the timetable gives them in this course. */
function useRoles() {
  const { t } = useTranslation()
  return (member: StaffMember) =>
    member.roles.length > 0
      ? member.roles.map((role) => t(`course.staff.${role}`)).join(', ')
      : t('course.staff.staff')
}

/** The course's staff as chips in one scrolling row (initials and name, their roles). */
export function StaffChips({
  staff,
  onOpen,
}: {
  staff: StaffMember[]
  onOpen: (member: StaffMember) => void
}) {
  const roles = useRoles()
  if (staff.length === 0) return null
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      {staff.map((member) => (
        <Chip
          key={member.id}
          label={`${member.fullName}, ${roles(member)}`}
          icon="person"
          onPress={() => onOpen(member)}
        />
      ))}
    </ScrollView>
  )
}

/**
 * A person on the staff (courses-ux 02 §2.5, as a sheet): initials on a neutral shape, name, what
 * they do in this course, online in words, Email when the API found a work address (the phone's
 * mail app, pre-addressed), Message, and the other courses they teach the student.
 */
export function PersonSheet({
  member,
  courseName,
  onClose,
}: {
  member: StaffMember | null
  courseName: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const roles = useRoles()
  const person = usePerson(member?.id ?? null)
  const detail = person.data
  const others = (detail?.courses ?? []).filter((c) => c.fullName !== courseName)
  return (
    <Sheet open={member !== null} onClose={onClose} closeLabel={t('common.close')}>
      {member ? (
        <View style={styles.body}>
          <View style={styles.head}>
            <ShapeBadge shape="cookie9" size={64} fill={color.surfaceContainerHighest}>
              <Text
                style={[type.titleL, styles.ink]}
                importantForAccessibility="no"
                accessibilityElementsHidden
              >
                {initialsOf(member.fullName)}
              </Text>
            </ShapeBadge>
            <View style={styles.flex}>
              <Text accessibilityRole="header" style={[type.headlineS, styles.ink]}>
                {member.fullName}
              </Text>
              <Text style={[type.bodyM, styles.muted]}>
                {t('person.roleIn', { role: roles(member), course: courseName })}
              </Text>
              {member.online ? (
                <Text style={[type.bodyM, styles.online]}>{t('person.online')}</Text>
              ) : null}
            </View>
          </View>
          <View style={styles.start}>
            <Button
              label={t('person.message')}
              icon="chat"
              accessibilityHint={t('person.messageNamed', { name: member.fullName })}
              onPress={() => {
                onClose()
                router.push({
                  pathname: '/conversation/[id]',
                  params: { id: `dm-${member.id}`, name: member.fullName },
                })
              }}
            />
            {detail?.email ? (
              <Button
                label={t('person.email')}
                icon="mail"
                variant="tonal"
                accessibilityHint={t('person.emailTo', { name: member.fullName })}
                onPress={() =>
                  void Linking.openURL(`mailto:${detail.email}`).catch(() => undefined)
                }
              />
            ) : person.isPending ? (
              <Skeleton style={styles.skeleton} />
            ) : null}
          </View>
          {detail && !detail.email && detail.staffPages.length > 0 ? (
            <View style={styles.pages}>
              <Text style={[type.bodyM, styles.muted]}>{t('person.noEmail')}</Text>
              {detail.staffPages.map((page) => (
                <Button
                  key={page.url}
                  label={page.name}
                  icon="openInNew"
                  variant="text"
                  onPress={() => openLink(page.url)}
                />
              ))}
            </View>
          ) : null}
          {others.length > 0 ? (
            <View>
              <SectionTitle>{t('person.alsoTeaches')}</SectionTitle>
              <List>
                {others.map((course) => (
                  <ListItem
                    key={course.courseId}
                    icon="menuBook"
                    headline={course.fullName}
                    chevron
                    onPress={() => {
                      onClose()
                      router.push({
                        pathname: '/courses/[courseId]',
                        params: { courseId: String(course.courseId) },
                      })
                    }}
                  />
                ))}
              </List>
            </View>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  chips: { gap: space.sm, paddingHorizontal: space.lg },
  body: { gap: space.lg, paddingHorizontal: space.xl, paddingBottom: space.xl },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  flex: { flex: 1 },
  start: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pages: { gap: space.xs, alignItems: 'flex-start' },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  online: { color: color.success },
  skeleton: { height: 40, width: 120, borderRadius: 20 },
})
