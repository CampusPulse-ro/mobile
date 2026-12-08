import Constants from 'expo-constants'
import * as Updates from 'expo-updates'
import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'

import { ApiError, isUnreachable } from '@/api/client'
import { useApiReadiness } from '@/api/health'
import { Button } from '@/components/Button'
import { List, ListItem, SectionTitle } from '@/components/List'
import { previewBuild } from '@/config'
import { useDateTimeFormat } from '@/i18n/format'

/**
 * Profile → About (the web's `About`): where the timetable comes from and the server's state; on
 * a phone also the app itself: its version, the update it runs (embedded, or the date of the EAS
 * Update), the channel on preview builds, and Native check there.
 */
export function AboutSection() {
  const { t } = useTranslation()
  const router = useRouter()
  const format = useDateTimeFormat()
  const ready = useApiReadiness()
  const server = ready.isPending
    ? t('profile.server.checking')
    : ready.data
      ? t('profile.server.online')
      : ready.error instanceof ApiError && ready.error.status === 503
        ? t('profile.server.degraded')
        : isUnreachable(ready.error)
          ? t('profile.server.unreachable')
          : t('profile.server.unreachable')
  const version = Constants.expoConfig?.version ?? ''
  const update =
    Updates.isEmbeddedLaunch || !Updates.createdAt
      ? t('profile.app.builtIn')
      : t('profile.app.updated', { date: format.dateTime(Updates.createdAt) })
  const app = [
    update,
    previewBuild && Updates.channel ? t('profile.app.channel', { channel: Updates.channel }) : null,
  ]
    .filter(Boolean)
    .join('\n')

  return (
    <>
      <SectionTitle>{t('profile.aboutTitle')}</SectionTitle>
      <List>
        <ListItem icon="info" headline={t('profile.source')} supporting={t('profile.sourceBody')} />
        <ListItem
          icon="cloudDone"
          headline={t('profile.server.label')}
          supporting={server}
          trailing={
            ready.isError ? (
              <Button
                label={t('profile.server.retry')}
                variant="text"
                size="sm"
                onPress={() => void ready.refetch()}
              />
            ) : undefined
          }
        />
        <ListItem
          icon="extension"
          headline={`${t('profile.app.title')} ${version}`}
          supporting={app}
        />
        {previewBuild ? (
          <ListItem
            icon="extension"
            headline={t('nativeCheck.open')}
            supporting={t('nativeCheck.openAbout')}
            chevron
            onPress={() => router.push('/profile/native')}
          />
        ) : null}
      </List>
    </>
  )
}
