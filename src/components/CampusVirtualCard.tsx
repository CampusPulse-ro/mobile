import { useRouter } from 'expo-router'
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'

import { useMe } from '@/auth/account'
import type { ServerOutcome } from '@/campusVirtual/serverApi'
import type { useCampusVirtual } from '@/campusVirtual/useCampusVirtual'
import { Button, Heading, Muted } from '@/components/ui'
import { color, radius, space } from '@/design/legacy'

/**
 * Profile's Campus Virtual section: connect, see who is connected, open the assignments,
 * reconnect, disconnect. The connection (`useCampusVirtual()`) comes from the screen, which shares
 * it with the Account section. It also says whether CampusPulse's server has the connection (so
 * the web app can use it), and why not when it refused it. Disconnect asks first: it removes the
 * connection from the server too.
 */
export function CampusVirtualCard({
  campusVirtual,
}: {
  campusVirtual: ReturnType<typeof useCampusVirtual>
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const me = useMe()
  const { state, connect, disconnect, disconnectProblem, retry } = campusVirtual

  const confirmDisconnect = () =>
    Alert.alert(
      t('campusVirtual.disconnectTitle'),
      t('campusVirtual.disconnectBody'),
      [
        { text: t('campusVirtual.cancel'), style: 'cancel', isPreferred: true },
        {
          text: t('campusVirtual.disconnect'),
          style: 'destructive',
          onPress: () => void disconnect(),
        },
      ],
      { cancelable: true },
    )

  // Without UPT linked the server can't keep it (an older connection, or UPT unlinked since).
  const server: ServerOutcome | null =
    state.status === 'connected' && me.data?.uptLinked === false
      ? 'needsUpt'
      : state.status === 'connected'
        ? state.server
        : null

  return (
    <View style={styles.card}>
      <Heading>{t('campusVirtual.title')}</Heading>

      {state.status === 'loading' ? (
        <View style={styles.row}>
          <ActivityIndicator color={color.inkMuted} />
          <Muted>{t('campusVirtual.loading')}</Muted>
        </View>
      ) : null}

      {state.status === 'disconnected' || state.status === 'connecting' ? (
        <>
          <Muted>{t('campusVirtual.about')}</Muted>
          <Button
            label={
              state.status === 'connecting'
                ? t('campusVirtual.connecting')
                : t('campusVirtual.connect')
            }
            busy={state.status === 'connecting'}
            onPress={() => void connect()}
          />
        </>
      ) : null}

      {state.status === 'connected' ? (
        <>
          <Muted>
            {state.fullname
              ? t('campusVirtual.connectedAs', { name: state.fullname })
              : t('campusVirtual.connected')}
          </Muted>
          {server ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.note, server !== 'saved' && styles.problem]}
            >
              {t(`campusVirtual.server.${server}`)}
            </Text>
          ) : null}
          <Button label={t('assignments.title')} onPress={() => router.push('/assignments')} />
          <Button
            label={t('campusVirtual.disconnect')}
            variant="secondary"
            onPress={confirmDisconnect}
          />
        </>
      ) : null}

      {state.status === 'expired' ? (
        <>
          <Muted>{t('campusVirtual.expired')}</Muted>
          <Button label={t('campusVirtual.reconnect')} onPress={() => void connect()} />
        </>
      ) : null}

      {state.status === 'error' ? (
        <>
          <Muted style={styles.problem}>
            {state.problem === 'refused'
              ? t('campusVirtual.errorRefused')
              : state.problem === 'rejected'
                ? t('campusVirtual.errorRejected', { code: state.code })
                : t('campusVirtual.errorUnreachable')}
          </Muted>
          <Button
            label={t('campusVirtual.retry')}
            onPress={() => void (state.problem === 'refused' ? connect() : retry())}
          />
          <Button
            label={t('campusVirtual.disconnect')}
            variant="secondary"
            onPress={confirmDisconnect}
          />
        </>
      ) : null}

      {disconnectProblem ? (
        <Text accessibilityLiveRegion="polite" style={[styles.note, styles.problem]}>
          {disconnectProblem === 'unreachable'
            ? t('campusVirtual.disconnectUnreachable')
            : t('campusVirtual.disconnectFailed')}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  note: { color: color.inkSoft, fontSize: 15 },
  problem: { color: color.warn },
})
