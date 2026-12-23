import { useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { isRunning, useHandIns } from '@/activity/assign/handIns'
import { signOut } from '@/auth'
import { useCampusVirtual } from '@/campusVirtual/useCampusVirtual'
import { Button } from '@/components/Button'
import { Dialog } from '@/components/Dialog'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { SectionTitle } from '@/components/List'
import { Text } from '@/components/Text'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { useLandingFade } from '@/flight/FlightHost'
import { useFlightScreen } from '@/flight/useFlightScreen'
import { AboutSection } from '@/profile/AboutSection'
import { AccountSection } from '@/profile/AccountSection'
import { CampusVirtualSection } from '@/profile/CampusVirtualSection'
import { DeleteAccount } from '@/profile/DeleteAccount'
import { FilesSection } from '@/profile/FilesSection'
import { NotificationsSection } from '@/profile/NotificationsSection'
import { RemindersSection } from '@/profile/RemindersSection'
import { TimetableSection } from '@/profile/TimetableSection'
import { unregisterPush } from '@/push'
import { useRunningQuizzes } from '@/quiz/attempt/kept'
import { color, space, type } from '@/theme'

/**
 * Profile, in D (the web's `ProfilePage`, phone size): who is signed in and how they sign in, the
 * timetable, class reminders, Campus Virtual, files on this phone, language, about the app, sign
 * out, delete account.
 * It grows out of the avatar and goes back into it (the Flight layer).
 */
export default function ProfileScreen() {
  const { t } = useTranslation()
  // One Campus Virtual connection for both sections: the account offers to connect it right
  // after UPT is linked, and its own section shows the result.
  const campusVirtual = useCampusVirtual()
  const insets = useSafeAreaInsets()
  const flight = useFlightScreen('account', color.primaryFixedDim)
  const body = useLandingFade()
  const bar = useAppBarScroll()
  // Signing out cancels a hand-in under way, and loses quiz answers that only this phone has: that
  // is asked first.
  const sending = [...useHandIns().values()].filter((job) => isRunning(job.step))
  const quizzes = useRunningQuizzes().filter((quiz) => quiz.waiting > 0)
  const [asking, setAsking] = useState(false)
  // Opened from the inbox's settings: there, once it has its place.
  const at = useLocalSearchParams<{ at?: string }>().at
  const scroll = useRef<Animated.ScrollView>(null)
  const arrived = useRef(false)
  const arrive = (y: number) => {
    if (at !== 'notifications' || arrived.current) return
    if (y > 0) scroll.current?.scrollTo({ y: y - insets.top - BAR, animated: false })
  }
  const quoted = (items: { name: string }[]) =>
    items.map(({ name }) => t('assign.send.quoted', { name })).join(', ')
  return (
    <View style={styles.screen}>
      <Animated.View style={[styles.screen, body]}>
        <Animated.ScrollView
          ref={scroll}
          onScroll={bar.onScroll}
          onScrollBeginDrag={() => {
            arrived.current = true
          }}
          scrollEventThrottle={16}
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + BAR + space.sm, paddingBottom: insets.bottom + space.xxl },
          ]}
        >
          <AccountSection campusVirtual={campusVirtual} />
          <TimetableSection />
          <RemindersSection />
          <View onLayout={(e) => arrive(e.nativeEvent.layout.y)}>
            <NotificationsSection />
          </View>
          <CampusVirtualSection campusVirtual={campusVirtual} />
          <FilesSection />
          <SectionTitle>{t('profile.language')}</SectionTitle>
          <View style={styles.language}>
            <LanguageSwitch />
          </View>
          <AboutSection />
          <View style={styles.signOut}>
            <Button
              label={t('auth.signOut')}
              variant="tonal"
              size="lg"
              icon="logout"
              onPress={() =>
                sending.length + quizzes.length > 0 ? setAsking(true) : void signOutHere()
              }
            />
            <Text style={[type.bodyS, styles.muted]}>{t('profile.signOutAbout')}</Text>
          </View>
          <DeleteAccount />
        </Animated.ScrollView>
      </Animated.View>
      <TopAppBar
        title={t('profile.title')}
        scrollY={bar.scrollY}
        onBack={() => void flight.close()}
        backLabel={t('nav.back')}
      />
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        icon="warning"
        title={t(sending.length > 0 ? 'assign.send.signOutTitle' : 'quiz.signOut.title')}
        actions={
          <>
            <Button
              label={t('assignments.cancel')}
              variant="text"
              onPress={() => setAsking(false)}
            />
            <Button
              label={t('auth.signOut')}
              variant="text"
              onPress={() => {
                setAsking(false)
                void signOutHere()
              }}
            />
          </>
        }
      >
        {[
          sending.length > 0 ? t('assign.send.signOutBody', { names: quoted(sending) }) : null,
          quizzes.length > 0 ? t('quiz.signOut.body', { names: quoted(quizzes) }) : null,
        ]
          .filter(Boolean)
          .join(' ')}
      </Dialog>
    </View>
  )
}

/** Signing out forgets this phone for push first, while the token still works; then the session. */
async function signOutHere() {
  await unregisterPush()
  await signOut()
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: space.lg },
  language: { paddingHorizontal: space.xs },
  signOut: { marginTop: space.xl, gap: space.sm },
  muted: { color: color.onSurfaceVariant, textAlign: 'center' },
})
