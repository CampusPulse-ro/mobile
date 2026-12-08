import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, Text, View } from 'react-native'

import { problemType } from '@/api/client'
import { meKey, useLinkUpt, useMe } from '@/auth/account'
import { ChangeEmailFlow } from '@/auth/ChangeEmail'
import { ErrorState, LoadingState } from '@/components/States'
import { Button, Screen } from '@/components/ui'
import { color, radius, space, type } from '@/design/legacy'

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
          about={t('account.change.about')}
          current={me.data.email ?? ''}
          onChanged={(next) => {
            queryClient.setQueryData(meKey, next)
            leave()
          }}
          onCancel={leave}
          aside={
            linkFirst ? (
              <View style={styles.note}>
                <Text style={styles.noteText}>{t('account.change.linkFirst')}</Text>
                {linkProblem ? <Text style={styles.problem}>{linkProblem}</Text> : null}
                <Button
                  label={t('account.change.linkFirstButton')}
                  variant="secondary"
                  busy={link.isPending}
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
              </View>
            ) : null
          }
        />
      </>
    )
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.xxl,
    gap: space.xl,
  },
  note: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  noteText: { ...type.bodySmall, color: color.inkSoft },
  problem: { ...type.bodySmall, color: color.warn },
})
