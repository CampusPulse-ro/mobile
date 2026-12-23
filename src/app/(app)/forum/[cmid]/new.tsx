import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAssignmentText } from '@/activity/text'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { Dialog } from '@/components/Dialog'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { BAR, TopAppBar, useAppBarScroll } from '@/components/TopAppBar'
import { useConnected } from '@/courses/api'
import { justStarted, startDiscussion, useForum, type Discussion } from '@/forums/api'
import { AttachButton, Attachments } from '@/forums/Attachments'
import { Rows } from '@/forums/ForumView'
import { usePosting } from '@/forums/usePosting'
import { color, space, type } from '@/theme'

/**
 * A new discussion in a forum (`/forum/<cmid>/new`): subject, message, the group when the forum has
 * them, attachments within its limits. Post asks first, naming the forum and who reads it. Leaving
 * keeps what is written.
 */
export default function NewDiscussionScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const navigation = useNavigation()
  const insets = useSafeAreaInsets()
  const bar = useAppBarScroll()
  const snackbar = useSnackbar()
  const text = useAssignmentText()
  const cmid = Number(useLocalSearchParams<{ cmid: string }>().cmid)
  const { connected } = useConnected()
  const forum = useForum(cmid, { enabled: connected && cmid > 0 }).data
  const posting = usePosting(
    `forum-${cmid}`,
    {
      canAttach: forum?.canAttach ?? false,
      maxAttachments: forum?.maxAttachments ?? 0,
      maxBytes: forum?.maxBytes ?? null,
    },
    { subject: true },
  )
  const [group, setGroup] = useState<number | null>(null)
  const [confirming, setConfirming] = useState(false)
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'))
  const groups = forum?.groups ?? []
  const groupId = group ?? groups[0]?.id ?? null

  const send = async () => {
    setConfirming(false)
    let made: Pick<Discussion, 'id' | 'name'> | undefined
    const started = Date.now()
    const ok = await posting.send(
      async (draft) => {
        made = await startDiscussion(cmid, draft)
      },
      {
        groupId,
        // By its subject, since a list doesn't say which ones are the student's own.
        landed: async () => {
          made = await justStarted(cmid, posting.subject.trim(), started)
          return made !== undefined
        },
      },
    )
    if (!ok || !made) return
    const params = { id: String(made.id), name: made.name }
    if (navigation.isFocused()) {
      snackbar(t('forum.started'))
      router.replace({ pathname: '/discussion/[id]', params })
    }
    // The student left while it was on its way: it says so, and takes them there if they want.
    else
      snackbar(t('forum.started'), {
        label: t('assign.send.view'),
        onPress: () => router.push({ pathname: '/discussion/[id]', params }),
      })
  }

  return (
    <View style={styles.screen}>
      <Animated.View style={styles.screen}>
        <KeyboardAwareScrollView
          onScroll={bar.onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          bottomOffset={space.xxl}
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + BAR + space.sm, paddingBottom: insets.bottom + space.xxl },
          ]}
        >
          {!forum ? (
            <Rows label={t('forum.loading')} count={2} />
          ) : (
            <>
              <Text style={[type.bodyM, styles.muted]}>{forum.name}</Text>
              {!forum.canStartDiscussion ? (
                <Banner tone="info" icon="lock">
                  {t('forum.closed')}
                </Banner>
              ) : null}
              <TextField
                label={t('forum.subject')}
                value={posting.subject}
                onChangeText={posting.setSubject}
                maxLength={255}
                editable={!posting.sending}
              />
              {groups.length > 1 ? (
                <View style={styles.groups}>
                  <Text style={[type.labelL, styles.muted]}>{t('forum.group')}</Text>
                  <View style={styles.chips}>
                    {groups.map((g) => (
                      <Chip
                        key={g.id}
                        kind="filter"
                        label={g.name}
                        selected={groupId === g.id}
                        onPress={() => setGroup(g.id)}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
              <TextField
                label={t('forum.messageLabel')}
                value={posting.message}
                onChangeText={posting.setMessage}
                multiline
                editable={!posting.sending}
              />
              {forum.canAttach ? (
                <View style={styles.attach}>
                  <AttachButton
                    onPick={(source) => void posting.attach(source)}
                    disabled={posting.sending}
                  />
                  <Text style={[type.bodyM, styles.muted, styles.flex]}>
                    {forum.maxBytes
                      ? t('forum.limits', {
                          count: forum.maxAttachments,
                          size: text.size(forum.maxBytes),
                        })
                      : t('forum.limitsCount', { count: forum.maxAttachments })}
                  </Text>
                </View>
              ) : null}
              <Attachments
                files={posting.files}
                maxBytes={forum.maxBytes}
                onRemove={posting.remove}
                disabled={posting.sending}
              />
              {posting.failure ? (
                <Banner tone="error" alert>
                  {posting.failure}
                </Banner>
              ) : null}
              <Button
                label={t('forum.post')}
                icon="send"
                size="lg"
                disabled={posting.problem !== null || !forum.canStartDiscussion}
                loading={posting.sending}
                onPress={() => setConfirming(true)}
              />
              {posting.problem && !posting.empty ? (
                <Text style={[type.bodyS, styles.muted]}>{posting.problem}</Text>
              ) : null}
            </>
          )}
        </KeyboardAwareScrollView>
      </Animated.View>
      <TopAppBar
        title={t('forum.newDiscussion')}
        scrollY={bar.scrollY}
        onBack={back}
        backLabel={t('nav.back')}
      />
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        icon="forum"
        title={t('forum.confirmNew', { forum: forum?.name ?? '' })}
        actions={
          <>
            <Button label={t('forum.cancel')} variant="text" onPress={() => setConfirming(false)} />
            <Button label={t('forum.post')} variant="text" onPress={() => void send()} />
          </>
        }
      >
        <Text style={[type.titleS, styles.ink]}>{posting.subject.trim()}</Text>
        <Text style={[type.bodyM, styles.muted]}>{t('forum.confirmBody')}</Text>
      </Dialog>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: space.lg, gap: space.lg },
  groups: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  attach: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginLeft: -space.sm },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
})
