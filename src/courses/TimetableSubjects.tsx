import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { List, ListItem } from '@/components/List'
import { SubjectAvatar } from '@/components/Shape'
import { Text } from '@/components/Text'
import { shortOf, stableLook } from '@/shared/timetable/model'
import { color, space, type } from '@/theme'
import { useSubjectLooks } from '@/timetable/hooks'

import { useClassLine, useComingClasses } from './classes'
import { nextOfEach } from './subjects'

/**
 * The student's subjects while there are no courses from Campus Virtual to show (the web's
 * `TimetableSubjects`): from their timetable, each with when and where it meets next (within four
 * weeks), the soonest first. A row opens that day. Nothing without a timetable.
 */
export function TimetableSubjects() {
  const { t } = useTranslation()
  const router = useRouter()
  const classLine = useClassLine()
  const coming = useComingClasses()
  const looks = useSubjectLooks(coming)
  const next = nextOfEach(coming)
  if (next.length === 0) return null
  return (
    <View style={styles.section}>
      <Text style={[type.labelL, styles.title]} accessibilityRole="header">
        {t('courses.fromTimetable')}
      </Text>
      <List>
        {next.map((c) => {
          const short = shortOf(c.o)
          const look = looks.get(short) ?? stableLook(short)
          return (
            <ListItem
              key={c.o.subjectId}
              leading={<SubjectAvatar short={short} tone={look.tone} shape={look.shape} />}
              headline={c.o.subject}
              supporting={classLine(c)}
              accessibilityRole="link"
              onPress={() => router.navigate({ pathname: '/', params: { day: c.date } })}
            />
          )
        })}
      </List>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  title: { color: color.primary, paddingHorizontal: space.xs, paddingTop: space.md },
})
