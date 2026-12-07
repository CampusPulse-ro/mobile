import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet } from 'react-native'

import { meKey, useMe } from '@/auth/account'
import { ChangeEmailFlow } from '@/auth/ChangeEmail'
import { Button, Screen } from '@/components/ui'
import { space } from '@/design/legacy'

/**
 * The optional setup step after a first "Continue with UPT" (api #76): where sign-in codes should
 * go. Codes to UPT's Outlook often land in Junk, so a personal address is offered; Skip leaves the
 * UPT one. Pushed onto the setup stack, so it slides in and out like the other steps.
 */
export default function CodesStep() {
  const { t } = useTranslation()
  const router = useRouter()
  const queryClient = useQueryClient()
  const me = useMe()
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/setup'))

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ChangeEmailFlow
          title={t('setup.codes.title')}
          about={t('setup.codes.about')}
          current={me.data?.email ?? ''}
          onChanged={(next) => {
            queryClient.setQueryData(meKey, next)
            leave()
          }}
          onCancel={leave}
        />
        <Button label={t('setup.codes.skip')} variant="secondary" onPress={leave} />
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.xxl,
    gap: space.lg,
  },
})
