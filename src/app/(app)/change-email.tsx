import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { problemType } from '@/api/client'
import { meKey, useLinkUpt, useMe } from '@/auth/account'
import { keepPush } from '@/auth/devices'
import { ChangeEmailFlow } from '@/auth/ChangeEmail'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { FlowScreen } from '@/components/FlowScreen'
import { ErrorState, LoadingState } from '@/components/States'
import { space } from '@/theme'

/**
 * Profile → Account → "Change email": a personal address for sign-in codes (api #76). When the
 * account's email is its UPT address and UPT isn't linked, it suggests linking UPT first: then only
 * the new address needs a code, instead of one to the UPT address too, where codes land in Junk.
 */
export default function ChangeEmailScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const queryClient = useQueryClient()
  const me = useMe()
  const link = useLinkUpt()
  const [linkProblem, setLinkProblem] = useState<string | null>(null)
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/profile'))

  let body
  if (me.isPending) body = <LoadingState />
  else if (!me.data) body = <ErrorState error={me.error} onRetry={() => void me.refetch()} />
  else {
    const linkFirst = me.data.emailIsUpt && !me.data.uptLinked
    body = (
      <>
        <ChangeEmailFlow
          title={t('account.change.title')}
          about={`${t('account.change.about')} ${t('account.devices.onEmailChange')}`}
          current={me.data.email ?? ''}
          onChanged={(next) => {
            queryClient.setQueryData(meKey, next)
            // It signed the other devices out, and may have taken this phone's push with them.
            void keepPush()
            leave()
          }}
          onCancel={leave}
          aside={
            linkFirst ? (
              <View style={styles.note}>
                <Banner
                  tone={linkProblem ? 'error' : 'info'}
                  icon="link"
                  action={
                    <Button
                      label={t('account.change.linkFirstButton')}
                      variant="text"
                      size="sm"
                      loading={link.isPending}
                      onPress={() => {
                        setLinkProblem(null)
                        link.mutate(undefined, {
                          onError: (error) =>
                            setLinkProblem(
                              problemType(error) === 'identity-in-use'
                                ? t('account.identityInUse')
                                : problemType(error) === 'already-linked'
                                  ? t('account.alreadyLinked')
                                  : t('account.linkFailed'),
                            ),
                        })
                      }}
                    />
                  }
                >
                  {linkProblem ?? t('account.change.linkFirst')}
                </Banner>
              </View>
            ) : null
          }
        />
      </>
    )
  }

  return <FlowScreen>{body}</FlowScreen>
}

const styles = StyleSheet.create({
  note: { marginTop: space.lg },
})
