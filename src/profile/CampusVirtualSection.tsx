import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { ConnectProblemSheet } from '@/campusVirtual/ConnectProblemSheet'
import type { useCampusVirtual } from '@/campusVirtual/useCampusVirtual'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { List, ListItem, SectionTitle } from '@/components/List'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'

/**
 * Profile → Campus Virtual, in D: connect, who is connected, connect again and disconnect. The
 * connection lives on CampusPulse's server (`useCampusVirtual()`, from the screen, which shares it
 * with the account section's offer after UPT is linked); a connect that didn't work says why in a
 * sheet. Disconnect asks first: every device and the web app lose it.
 */
export function CampusVirtualSection({
  campusVirtual,
}: {
  campusVirtual: ReturnType<typeof useCampusVirtual>
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const [confirming, setConfirming] = useState(false)
  const { state, connect, disconnect, disconnectProblem, retry, problem, clearProblem } =
    campusVirtual

  let body
  if (state.status === 'loading') {
    body = <Skeleton style={styles.skeleton} />
  } else if (state.status === 'disconnected' || state.status === 'connecting') {
    // The reason is long: the row says it in full, the action sits under it.
    body = (
      <View style={styles.stack}>
        <List>
          <ListItem
            icon="school"
            headline={t('campusVirtual.title')}
            supporting={t('campusVirtual.about')}
          />
        </List>
        <View style={styles.start}>
          <Button
            label={t('campusVirtual.connect')}
            icon="link"
            loading={state.status === 'connecting'}
            onPress={() => void connect()}
          />
        </View>
      </View>
    )
  } else if (state.status === 'connected') {
    body = (
      <View style={styles.stack}>
        <List>
          <ListItem
            icon="cloudDone"
            headline={
              state.fullname
                ? t('campusVirtual.connectedAs', { name: state.fullname })
                : t('campusVirtual.connected')
            }
            supporting={[
              state.until === null
                ? null
                : `${t('campusVirtual.until', { date: format.date(state.until) })}. ${t('campusVirtual.untilWhy')}`,
              t('campusVirtual.server.saved'),
            ]
              .filter(Boolean)
              .join('\n')}
          />
        </List>
        <View style={styles.start}>
          <Button
            label={t('campusVirtual.disconnect')}
            variant="text"
            size="sm"
            onPress={() => setConfirming(true)}
          />
        </View>
      </View>
    )
  } else if (state.status === 'expired') {
    body = (
      <View style={styles.stack}>
        <List>
          <ListItem
            icon="cloudOff"
            headline={
              state.at === null
                ? t('campusVirtual.notice.ended')
                : t('campusVirtual.notice.endedOn', { date: format.date(state.at) })
            }
            supporting={t('campusVirtual.expiredBody')}
          />
        </List>
        <View style={styles.start}>
          <Button
            label={t('campusVirtual.notice.reconnect')}
            icon="link"
            onPress={() => void connect()}
          />
        </View>
      </View>
    )
  } else {
    body = (
      <Banner
        tone="error"
        action={
          <Button label={t('campusVirtual.retry')} variant="text" size="sm" onPress={retry} />
        }
      >
        {t('campusVirtual.errorUnreachable')}
      </Banner>
    )
  }

  return (
    <>
      <SectionTitle>{t('campusVirtual.title')}</SectionTitle>
      {body}
      {disconnectProblem ? (
        <View style={styles.banner}>
          <Banner tone="error" alert>
            {disconnectProblem === 'unreachable'
              ? t('campusVirtual.disconnectUnreachable')
              : t('campusVirtual.disconnectFailed')}
          </Banner>
        </View>
      ) : null}
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('campusVirtual.disconnectTitle')}
        icon="linkOff"
        actions={
          <>
            <Button
              label={t('campusVirtual.cancel')}
              variant="text"
              onPress={() => setConfirming(false)}
            />
            <Button
              label={t('campusVirtual.disconnect')}
              variant="textDanger"
              onPress={() => {
                setConfirming(false)
                void disconnect()
              }}
            />
          </>
        }
      >
        <Text style={[type.bodyM, styles.muted]}>{t('campusVirtual.disconnectBody')}</Text>
      </Dialog>
      <ConnectProblemSheet
        problem={problem}
        onClose={clearProblem}
        onConnect={() => void connect()}
      />
    </>
  )
}

const styles = StyleSheet.create({
  skeleton: { height: 72, borderRadius: radius.lg },
  stack: { gap: space.sm },
  end: { alignItems: 'flex-end' },
  start: { alignItems: 'flex-start', paddingHorizontal: space.sm },
  banner: { marginVertical: space.sm },
  muted: { color: color.onSurfaceVariant },
})
