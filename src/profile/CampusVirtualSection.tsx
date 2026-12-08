import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { useMe } from '@/auth/account'
import type { ServerOutcome } from '@/campusVirtual/serverApi'
import type { useCampusVirtual } from '@/campusVirtual/useCampusVirtual'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { List, ListItem, SectionTitle } from '@/components/List'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { color, radius, space, type } from '@/theme'

/**
 * Profile → Campus Virtual, in D: connect, who is connected, the assignments, reconnect and
 * disconnect, and whether CampusPulse's server has the connection (so the web app can use it),
 * with why not when it refused it. Disconnect asks first: it removes the connection from the
 * server too. The connection (`useCampusVirtual()`) comes from the screen, which shares it with
 * the account section's offer after UPT is linked. (Connecting through the API alone is 3b.)
 */
export function CampusVirtualSection({
  campusVirtual,
}: {
  campusVirtual: ReturnType<typeof useCampusVirtual>
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const me = useMe()
  const [confirming, setConfirming] = useState(false)
  const { state, connect, disconnect, disconnectProblem, retry } = campusVirtual

  const server: ServerOutcome | null =
    state.status === 'connected' && me.data?.uptLinked === false
      ? 'needsUpt'
      : state.status === 'connected'
        ? state.server
        : null

  const disconnectButton = (
    <Button
      label={t('campusVirtual.disconnect')}
      variant="text"
      size="sm"
      onPress={() => setConfirming(true)}
    />
  )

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
      <List>
        <ListItem
          icon="cloudDone"
          headline={
            state.fullname
              ? t('campusVirtual.connectedAs', { name: state.fullname })
              : t('campusVirtual.connected')
          }
          supporting={server === 'saved' ? t('campusVirtual.server.saved') : undefined}
          trailing={disconnectButton}
        />
        <ListItem
          icon="assignment"
          headline={t('assignments.title')}
          chevron
          onPress={() => router.push('/assignments')}
        />
      </List>
    )
  } else if (state.status === 'expired') {
    body = (
      <List>
        <ListItem
          icon="cloudOff"
          headline={t('campusVirtual.title')}
          supporting={t('campusVirtual.expired')}
          trailing={
            <Button label={t('campusVirtual.reconnect')} size="sm" onPress={() => void connect()} />
          }
        />
      </List>
    )
  } else {
    body = (
      <View style={styles.stack}>
        <Banner
          tone="error"
          action={
            <Button
              label={t('campusVirtual.retry')}
              variant="text"
              size="sm"
              onPress={() => void (state.problem === 'refused' ? connect() : retry())}
            />
          }
        >
          {state.problem === 'refused'
            ? t('campusVirtual.errorRefused')
            : state.problem === 'rejected'
              ? t('campusVirtual.errorRejected', { code: state.code })
              : t('campusVirtual.errorUnreachable')}
        </Banner>
        <View style={styles.end}>{disconnectButton}</View>
      </View>
    )
  }

  return (
    <>
      <SectionTitle>{t('campusVirtual.title')}</SectionTitle>
      {server && server !== 'saved' ? (
        <View style={styles.banner}>
          <Banner tone="warning">{t(`campusVirtual.server.${server}`)}</Banner>
        </View>
      ) : null}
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
