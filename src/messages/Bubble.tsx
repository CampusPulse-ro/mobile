import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { useOpenTarget, targetOf } from '@/html/links'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'

import type { Message } from './api'
import type { Pending } from './outbox'

/** A web address, without the full stop or bracket that ends its sentence. */
const ADDRESS = /(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]}'’”])/i

/** A message's words, its web addresses as links (Campus Virtual's own open in the app). */
function Words({ text, ink }: { text: string; ink: string }) {
  const open = useOpenTarget()
  const parts = useMemo(() => text.split(ADDRESS), [text])
  return (
    <Text selectable style={[type.bodyL, { color: ink }]}>
      {parts.map((part, i) => {
        const target = i % 2 === 1 ? targetOf(part) : null
        return target ? (
          <Text
            key={i}
            style={styles.link}
            accessibilityRole="link"
            suppressHighlighting
            onPress={() => open(target, part)}
          >
            {part}
          </Text>
        ) : (
          part
        )
      })}
    </Text>
  )
}

/**
 * One message: mine on the right, theirs on the left, a sharper corner on the sender's side of a
 * run's last one, which also carries the run's time. Long-press selects its text.
 */
export function Bubble({
  message,
  who,
  author,
  time,
  first,
  last,
}: {
  message: Message
  /** For TalkBack: "You", or who wrote it. */
  who: string
  /** The sender's name over a run in a group. */
  author: string | null
  time: string
  first: boolean
  last: boolean
}) {
  const { t } = useTranslation()
  const open = useOpenTarget()
  const { own } = message
  // TalkBack reads the bubble as one; its links are actions on it.
  const links = message.text.split(ADDRESS).filter((_, i) => i % 2 === 1)
  return (
    <View style={[styles.side, own ? styles.mine : styles.theirs, first && styles.first]}>
      {author && first ? (
        <Text style={[type.labelM, styles.muted, styles.author]}>{author}</Text>
      ) : null}
      <View
        accessible
        accessibilityLabel={`${who}, ${time}: ${message.text}${own ? `. ${t('msg.sent')}` : ''}`}
        accessibilityActions={links.map((url) => ({
          name: url,
          label: t('msg.openLink', { url }),
        }))}
        onAccessibilityAction={(e) => {
          const target = targetOf(e.nativeEvent.actionName)
          if (target) open(target, e.nativeEvent.actionName)
        }}
        style={[
          styles.bubble,
          own ? styles.bubbleMine : styles.bubbleTheirs,
          last && (own ? styles.tailMine : styles.tailTheirs),
        ]}
      >
        <Words text={message.text} ink={own ? color.onPrimaryContainer : color.onSurface} />
      </View>
      {last ? (
        <View style={styles.time} importantForAccessibility="no-hide-descendants">
          <Text style={[type.labelM, styles.muted]}>{time}</Text>
          {own ? <Icon name="done" size={14} color={color.onSurfaceVariant} /> : null}
        </View>
      ) : null}
    </View>
  )
}

/** One of the student's own on its way, or one that didn't go: Try again, or give it up. */
export function PendingBubble({
  pending,
  onTryAgain,
  onDiscard,
}: {
  pending: Pending
  onTryAgain: () => void
  onDiscard: () => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const failed = pending.state === 'failed'
  return (
    <View style={[styles.side, styles.mine, styles.first]}>
      <View
        accessible
        accessibilityLabel={`${t('msg.youSaid')}, ${t(failed ? 'msg.notSent' : 'msg.sending')}: ${pending.text}`}
        style={[styles.bubble, failed ? styles.bubbleFailed : styles.bubbleMine, styles.tailMine]}
      >
        <Words
          text={pending.text}
          ink={failed ? color.onErrorContainer : color.onPrimaryContainer}
        />
      </View>
      {failed ? (
        <View style={styles.failed} accessibilityLiveRegion="polite">
          <View style={styles.time}>
            <Icon name="error" size={16} color={color.error} />
            <Text style={[type.labelM, styles.error]}>
              {pending.until
                ? t('msg.tooMany', { time: format.time(pending.until) })
                : t(
                    pending.unread
                      ? 'msg.notKnown'
                      : pending.refused
                        ? 'msg.refused'
                        : 'msg.notSent',
                  )}
            </Text>
          </View>
          <View style={styles.actions}>
            <Button label={t('msg.discard')} variant="text" size="sm" onPress={onDiscard} />
            <Button
              label={t('msg.tryAgain')}
              variant="text"
              size="sm"
              icon="refresh"
              onPress={onTryAgain}
            />
          </View>
        </View>
      ) : (
        <View style={styles.time} importantForAccessibility="no-hide-descendants">
          <Icon name="schedule" size={14} color={color.onSurfaceVariant} />
          <Text style={[type.labelM, styles.muted]}>{t('msg.sending')}</Text>
        </View>
      )}
    </View>
  )
}

const TAIL = 6
const styles = StyleSheet.create({
  side: { maxWidth: '84%', gap: 2, paddingTop: 2 },
  first: { paddingTop: space.md },
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  theirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  author: { paddingHorizontal: space.md, paddingBottom: 2 },
  bubble: {
    paddingHorizontal: space.lg,
    paddingVertical: 10,
    borderRadius: radius.lgInc,
  },
  bubbleMine: { backgroundColor: color.primaryContainer },
  bubbleTheirs: { backgroundColor: color.surfaceContainerHigh },
  bubbleFailed: { backgroundColor: color.errorContainer },
  tailMine: { borderBottomRightRadius: TAIL },
  tailTheirs: { borderBottomLeftRadius: TAIL },
  time: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.sm },
  failed: { alignItems: 'flex-end' },
  actions: { flexDirection: 'row' },
  link: { textDecorationLine: 'underline' },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
})
