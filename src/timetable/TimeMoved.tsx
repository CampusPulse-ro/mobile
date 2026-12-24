import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'

import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'

import type { SubjectToPick } from './api'
import { stepHref } from './semesters'

/**
 * Over the timetable: the faculty moved a class whose time the student had picked, so it is missing
 * until they pick one again. Nothing when there is none.
 */
export function TimeMoved({ subjects }: { subjects: SubjectToPick[] }) {
  const { t } = useTranslation()
  const router = useRouter()
  if (subjects.length === 0) return null
  return (
    <Banner
      tone="warning"
      action={
        <Button
          variant="text"
          size="sm"
          label={t('setup.prompt.pickTime')}
          onPress={() => router.push(stepHref('subjects', null))}
        />
      }
    >
      {subjects
        .map((one) => t('setup.prompt.timeMoved', { subject: one.shortName ?? one.name }))
        .join('\n')}
    </Banner>
  )
}
