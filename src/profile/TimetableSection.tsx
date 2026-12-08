import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet } from 'react-native'

import { Button } from '@/components/Button'
import { List, ListItem, SectionTitle } from '@/components/List'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { color, radius, type } from '@/theme'
import { useMySubjects, useSettings } from '@/timetable'

/**
 * Profile → Timetable (the web's `TimetableSettings`): the group, with Change (the setup from its
 * first step), and the optional subjects chosen (setup's subjects step for that group).
 */
export function TimetableSection() {
  const { t } = useTranslation()
  const router = useRouter()
  const settings = useSettings()
  const subjects = useMySubjects()
  const group = settings.data?.studyGroup ?? null
  const warning = settings.data?.fromAnotherSemester
    ? t('setup.prompt.fromAnotherSemester')
    : settings.data?.noLongerOffered
      ? t('setup.prompt.noLongerOffered')
      : null
  const optional = subjects.data?.filter((s) => s.choice !== 'fixed').length

  return (
    <>
      <SectionTitle>{t('profile.timetable.title')}</SectionTitle>
      {settings.isPending ? (
        <Skeleton style={styles.skeleton} />
      ) : (
        <List>
          <ListItem
            icon="groups"
            headline={
              group
                ? t('profile.timetable.group', {
                    programme: group.programmeCode,
                    year: group.year,
                    group: group.series ? `${group.series} ${group.label}` : group.label,
                  })
                : t('profile.timetable.noGroup')
            }
            supporting={
              warning ? (
                <Text style={[type.bodyM, styles.error]}>{warning}</Text>
              ) : (
                (group?.programmeName ?? t('profile.timetable.noGroupWhy'))
              )
            }
            trailing={
              <Button
                label={group ? t('profile.timetable.change') : t('profile.timetable.choose')}
                variant={group ? 'text' : 'filled'}
                size="sm"
                onPress={() => router.push('/setup')}
              />
            }
          />
          {group ? (
            <ListItem
              icon="school"
              headline={t('profile.timetable.subjects')}
              supporting={
                optional !== undefined
                  ? t('profile.timetable.subjectsChosen', { count: optional })
                  : undefined
              }
              chevron
              onPress={() =>
                router.push({ pathname: '/setup/subjects', params: { groupId: group.id } })
              }
            />
          ) : null}
        </List>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  skeleton: { height: 72, borderRadius: radius.lg },
  error: { color: color.error },
})
