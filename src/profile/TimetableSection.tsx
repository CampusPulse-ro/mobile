import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet } from 'react-native'

import { Button } from '@/components/Button'
import { List, ListItem, SectionTitle } from '@/components/List'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { color, radius, type } from '@/theme'
import { groupLabel, stepHref, useMySubjects, useSettings, type Ahead } from '@/timetable'
import { useTimetableText } from '@/timetable/hooks'

/**
 * Profile → Timetable (the web's `TimetableSettings`): the group, with Change (the setup from its
 * first step), and the optional subjects chosen (setup's subjects step for that group); then the
 * same for the coming semester, once its timetable is there.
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
  // The coming semester's are chosen beside this one's.
  const optional = subjects.data?.filter(
    (s) => s.choice !== 'fixed' && !s.fromAnotherSemester,
  ).length
  const ahead = settings.data?.nextSemester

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
                    group: groupLabel(group),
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
                settings.data?.chooseSubjects ? (
                  <Text style={[type.bodyM, styles.error]}>
                    {t('profile.timetable.subjectsMissing')}
                  </Text>
                ) : optional !== undefined ? (
                  t('profile.timetable.subjectsChosen', { count: optional })
                ) : undefined
              }
              chevron
              onPress={() => router.push(stepHref('subjects', null))}
            />
          ) : null}
        </List>
      )}
      {group && ahead ? <SemesterAhead ahead={ahead} /> : null}
    </>
  )
}

/** The same two rows for the coming semester. */
function SemesterAhead({ ahead }: { ahead: Ahead }) {
  const { t } = useTranslation()
  const router = useRouter()
  const text = useTimetableText()
  const { studyGroup, pickGroupAgain, chooseSubjects } = ahead
  const group = pickGroupAgain ? null : studyGroup
  return (
    <>
      <Text style={[type.labelL, styles.ahead]} accessibilityRole="header">
        {t('profile.timetable.aheadTitle', {
          number: ahead.number,
          date: text.dayMonth(ahead.startsOn),
        })}
      </Text>
      <List>
        <ListItem
          icon="groups"
          headline={
            group
              ? t('profile.timetable.group', {
                  programme: group.programmeCode,
                  year: group.year,
                  group: groupLabel(group),
                })
              : t('setup.prompt.pickAhead')
          }
          supporting={
            group ? (
              group.programmeName
            ) : (
              <Text style={[type.bodyM, styles.error]}>{t('profile.timetable.groupMissing')}</Text>
            )
          }
          chevron
          onPress={() => router.push(stepHref('group', ahead))}
        />
        {group ? (
          <ListItem
            icon="school"
            headline={t('profile.timetable.subjects')}
            supporting={
              chooseSubjects ? (
                <Text style={[type.bodyM, styles.error]}>
                  {t('profile.timetable.subjectsMissing')}
                </Text>
              ) : undefined
            }
            chevron
            onPress={() => router.push(stepHref('subjects', ahead))}
          />
        ) : null}
      </List>
    </>
  )
}

const styles = StyleSheet.create({
  skeleton: { height: 72, borderRadius: radius.lg },
  error: { color: color.error },
  ahead: { color: color.onSurfaceVariant, paddingHorizontal: 4, paddingTop: 20, paddingBottom: 8 },
})
