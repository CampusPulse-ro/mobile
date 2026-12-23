import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { ApiError, isUnreachable, problemType } from '@/api/client'
import { uptIdentity, useLinkUpt, useMe, useUnlinkUpt } from '@/auth/account'
import { waitMinutes } from '@/auth/CodeFlow'
import { signOutOthers } from '@/auth/devices'
import { unlinkRefusal } from '@/auth/refusals'
import type { useCampusVirtual } from '@/campusVirtual/useCampusVirtual'
import { Avatar } from '@/components/Avatar'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { List, ListItem, SectionTitle } from '@/components/List'
import { Skeleton } from '@/components/Skeleton'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'

type Message = { ok: boolean; text: string }

/**
 * Profile's top: who is signed in, then "How you sign in" (the web's D `SignInMethods`): the
 * email (change or add it) and UPT (link or unlink it), each a row with its action. Linking UPT
 * connects Campus Virtual in the same go (`campusVirtual/afterUpt.ts`); the connection (the
 * Campus Virtual section's, passed in) says what unlinking also drops.
 */
export function AccountSection({
  campusVirtual,
}: {
  campusVirtual: ReturnType<typeof useCampusVirtual>
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const format = useDateTimeFormat()
  const me = useMe()
  const link = useLinkUpt()
  const unlink = useUnlinkUpt()
  const [message, setMessage] = useState<Message | null>(null)
  const [confirming, setConfirming] = useState(false)
  const upt = uptIdentity(me.data)
  const email = me.data?.email ?? null

  const linkFailure = (error: unknown): string => {
    const kind = problemType(error)
    if (kind === 'identity-in-use') return t('account.identityInUse')
    if (kind === 'already-linked') return t('account.alreadyLinked')
    if (kind === 'microsoft-token-invalid') return t('account.uptRefused')
    if (error instanceof ApiError && error.status === 503) return t('account.uptUnavailable')
    if (error instanceof ApiError && error.status === 429) {
      return t('account.wait', { minutes: waitMinutes(error) })
    }
    if (error instanceof ApiError) return t('api.serverError')
    return isUnreachable(error) ? t('api.unreachable') : t('account.linkFailed')
  }

  const linkNow = () => {
    setMessage(null)
    link.mutate(undefined, {
      onSuccess: (linked) => {
        if (!linked) return // closed Microsoft's page
        setMessage({ ok: true, text: t('account.upt.linked') })
      },
      onError: (error) => setMessage({ ok: false, text: linkFailure(error) }),
    })
  }

  const unlinkNow = () => {
    setConfirming(false)
    setMessage(null)
    unlink.mutate(undefined, {
      onSuccess: () => setMessage({ ok: true, text: t('account.upt.unlinked') }),
      onError: (error) => {
        const { emailHint, availableAt } = unlinkRefusal(error)
        if (problemType(error) === 'unlink-code-required')
          return router.push({ pathname: '/unlink-upt', params: { to: emailHint } })
        setMessage({
          ok: false,
          text:
            problemType(error) === 'last-sign-in-method'
              ? t('account.upt.lastMethod')
              : problemType(error) === 'unlink-too-soon'
                ? availableAt === null
                  ? t('account.upt.tooSoon')
                  : t('account.upt.tooSoonUntil', { date: format.dateTime(availableAt) })
                : error instanceof ApiError && error.status === 429
                  ? t('account.wait', { minutes: waitMinutes(error) })
                  : isUnreachable(error)
                    ? t('api.unreachable')
                    : t('account.upt.unlinkFailed'),
        })
      },
    })
  }

  const campusVirtualConnected =
    campusVirtual.state.status === 'connected' || campusVirtual.state.status === 'expired'

  if (me.isPending) {
    return (
      <View style={styles.loading} accessibilityLabel={t('account.loading')}>
        <Skeleton style={styles.skeleton} />
      </View>
    )
  }
  if (!me.data) {
    return (
      <Banner
        tone="error"
        action={
          <Button
            label={t('api.retry')}
            variant="text"
            size="sm"
            onPress={() => void me.refetch()}
          />
        }
      >
        {t('account.loadFailed')}
      </Banner>
    )
  }

  return (
    <View>
      <List>
        <ListItem
          leading={<Avatar user={me.data} size={48} />}
          headline={
            <Text style={[type.titleM, styles.ink]} numberOfLines={2}>
              {me.data.displayName}
            </Text>
          }
          supporting={email ? <Address value={email} /> : t('profile.noEmail')}
        />
      </List>

      <SectionTitle>{t('account.methodsTitle')}</SectionTitle>
      <View style={styles.banners}>
        {message ? (
          <Banner
            tone={message.ok ? 'success' : 'error'}
            alert={!message.ok}
            onDismiss={() => setMessage(null)}
            dismissLabel={t('common.dismiss')}
          >
            {message.text}
          </Banner>
        ) : null}
      </View>
      <List>
        <ListItem
          icon="mail"
          headline={t('account.email.label')}
          supporting={
            email ? (
              <Address value={email} />
            ) : (
              `${t('account.email.none')} ${t('account.email.why')}`
            )
          }
          trailing={
            <Button
              label={email ? t('account.email.change') : t('account.email.add')}
              variant={email ? 'text' : 'filled'}
              size="sm"
              onPress={() => router.push(email ? '/change-email' : '/add-email')}
            />
          }
        />
        <ListItem
          icon="school"
          headline={t('account.upt.label')}
          supporting={
            upt
              ? `${upt.email ?? t('account.upt.linkedNoEmail')}\n${t('account.upt.linkedOn', {
                  date: format.date(Date.parse(upt.linkedAt)),
                })}`
              : `${t('account.upt.notLinked')}. ${
                  link.isPending ? t('account.upt.waiting') : t('account.upt.why')
                }`
          }
          trailing={
            upt ? (
              <Button
                label={t('account.upt.unlink')}
                variant="text"
                size="sm"
                disabled={!email}
                loading={unlink.isPending}
                onPress={() => setConfirming(true)}
              />
            ) : (
              <Button
                label={t('account.link')}
                size="sm"
                loading={link.isPending}
                onPress={linkNow}
              />
            )
          }
        />
      </List>
      <OtherDevices />
      {upt && !email ? (
        <Text style={[type.bodyS, styles.muted, styles.note]}>{t('account.uptOnly')}</Text>
      ) : null}

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('account.upt.unlinkTitle')}
        icon="linkOff"
        actions={
          <>
            <Button
              label={t('account.upt.cancel')}
              variant="text"
              onPress={() => setConfirming(false)}
            />
            <Button
              label={t('account.upt.unlinkConfirm')}
              variant="textDanger"
              onPress={unlinkNow}
            />
          </>
        }
      >
        <Text style={[type.bodyM, styles.muted]}>
          {campusVirtualConnected
            ? t('account.upt.unlinkBodyCampusVirtual', { email: email ?? '' })
            : t('account.upt.unlinkBody', { email: email ?? '' })}
        </Text>
      </Dialog>
    </View>
  )
}

/** "Sign out other devices", behind a confirmation. */
function OtherDevices() {
  const { t } = useTranslation()
  const snackbar = useSnackbar()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const signOutAll = async () => {
    setBusy(true)
    try {
      const count = await signOutOthers()
      snackbar(count > 0 ? t('account.devices.done', { count }) : t('account.devices.none'))
    } catch {
      snackbar(t('account.devices.failed'))
    } finally {
      setBusy(false)
      setAsking(false)
    }
  }
  return (
    <>
      <List style={styles.devices}>
        <ListItem
          icon="logout"
          headline={t('account.devices.title')}
          supporting={t('account.devices.why')}
          onPress={() => setAsking(true)}
        />
      </List>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        busy={busy}
        icon="logout"
        title={t('account.devices.confirmTitle')}
        actions={
          <>
            <Button
              label={t('account.upt.cancel')}
              variant="text"
              disabled={busy}
              onPress={() => setAsking(false)}
            />
            <Button
              label={t('account.devices.confirm')}
              variant="text"
              loading={busy}
              onPress={() => void signOutAll()}
            />
          </>
        }
      >
        {t('account.devices.confirmBody')}
      </Dialog>
    </>
  )
}

/**
 * An email address on one line: Android wraps text at a `.`, which broke addresses in the middle
 * ("sebastian / .boghiu@…"). One too long is shortened in the middle; TalkBack still reads it
 * whole.
 */
function Address({ value }: { value: string }) {
  return (
    <Text
      numberOfLines={1}
      ellipsizeMode="middle"
      style={[type.bodyM, styles.muted]}
      accessibilityLabel={value}
    >
      {value}
    </Text>
  )
}

const styles = StyleSheet.create({
  loading: { marginTop: space.sm },
  skeleton: { height: 72, borderRadius: radius.lg },
  banners: { gap: space.sm, marginBottom: space.sm },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  note: { marginTop: space.sm, paddingHorizontal: space.lg },
  devices: { marginTop: space.sm },
})
