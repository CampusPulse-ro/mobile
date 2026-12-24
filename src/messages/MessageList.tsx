import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import {
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
} from 'react-native'
import { KeyboardChatScrollView } from 'react-native-keyboard-controller'

import { Skeleton } from '@/components/Skeleton'
import { useLiveBarHeight } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'

import type { Conversation } from './api'
import { Bubble, PendingBubble } from './Bubble'
import { useDayLabel, type Row } from './model'
import type { Pending } from './outbox'

/** Within this far of the end (dp), a new message is followed. */
const NEAR_END = 120
/** Older messages are asked for this far before the first one (dp). */
const OLDER_AT = 800

export interface MessageListHandle {
  toEnd: () => void
}

/**
 * A conversation's messages, oldest first, resting at the end: it opens there (or at the New line,
 * when what follows it is more than a screen), follows what arrives while the student is at the end,
 * keeps their place when older ones load above, and moves with the keyboard, in the same frame as
 * the composer. The rows are plain views: a conversation loads 20 at a time.
 */
export function MessageList({
  ref,
  rows,
  pending,
  conversation,
  name,
  now,
  bottomInset,
  hasOlder,
  loadingOlder,
  onOlder,
  onAway,
  onTryAgain,
  onDiscard,
}: {
  ref: Ref<MessageListHandle>
  rows: Row[]
  pending: Pending[]
  conversation: Conversation | null
  name: string
  now: number
  /** What the composer covers of the keyboard's height (the gesture area under it). */
  bottomInset: number
  hasOlder: boolean
  loadingOlder: boolean
  onOlder: () => void
  /** Whether the student has scrolled away from the end. */
  onAway: (away: boolean) => void
  onTryAgain: (id: string) => void
  onDiscard: (id: string) => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const dayLabel = useDayLabel()
  const scroll = useRef<ScrollView>(null)
  const live = useLiveBarHeight()
  // Where the list is, for deciding: nothing here is drawn.
  const at = useRef({ y: 0, viewport: 0, content: 0, end: true, moved: false, newY: -1 })
  const [placed, setPlaced] = useState(false)
  const shown = useRef(false)
  const frame = useRef(0)

  const older = useRef(onOlder)
  useEffect(() => {
    older.current = hasOlder && !loadingOlder ? onOlder : () => undefined
  }, [hasOlder, loadingOlder, onOlder])

  /** After a layout: to the New line once, else to the end when the student was there. */
  const settle = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const now = at.current
      if (now.viewport === 0 || now.content === 0) return
      if (now.newY >= 0 && !now.moved) {
        now.moved = true
        // The end, when all of it fits with the New line in view.
        const y = Math.min(now.newY - now.viewport * 0.15, now.content - now.viewport)
        now.end = now.content - now.viewport - y < NEAR_END
        scroll.current?.scrollTo({ y: Math.max(0, y), animated: false })
      } else if (now.end) scroll.current?.scrollToEnd({ animated: shown.current })
      if (now.content < now.viewport + OLDER_AT) older.current()
      if (!shown.current) {
        shown.current = true
        setPlaced(true)
      }
    })
  }, [])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  useImperativeHandle(
    ref,
    () => ({
      toEnd: () => {
        at.current.moved = true
        at.current.end = true
        scroll.current?.scrollToEnd({ animated: true })
      },
    }),
    [],
  )

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent
    const end = contentSize.height - contentOffset.y - layoutMeasurement.height < NEAR_END
    at.current.y = contentOffset.y
    if (end !== at.current.end) {
      at.current.end = end
      onAway(!end)
    }
    if (contentOffset.y < OLDER_AT) older.current()
  }

  const group = conversation?.kind === 'group'
  return (
    <KeyboardChatScrollView
      ref={scroll as never}
      offset={bottomInset + live}
      keyboardLiftBehavior="always"
      // Android keeps the first visible row where it is when older ones are added above it.
      maintainVisibleContentPosition={MAINTAIN}
      onScroll={onScroll}
      scrollEventThrottle={16}
      onScrollBeginDrag={() => {
        at.current.moved = true
      }}
      onLayout={(e) => {
        at.current.viewport = e.nativeEvent.layout.height
        settle()
      }}
      onContentSizeChange={(_, height) => {
        at.current.content = height
        settle()
      }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      contentContainerStyle={styles.list}
      style={!placed && styles.hidden}
    >
      {loadingOlder ? (
        <View
          key="older"
          style={styles.older}
          accessible
          accessibilityLabel={t('msg.loadingOlder')}
        >
          <Skeleton style={styles.skeleton} />
          <Skeleton style={[styles.skeleton, styles.skMine]} />
        </View>
      ) : null}
      {rows.map((row) => {
        switch (row.kind) {
          case 'start':
            return (
              <Text key={row.key} style={[type.bodyS, styles.muted, styles.start]}>
                {conversation?.kind === 'self' ? t('msg.selfNote') : t('msg.start')}
              </Text>
            )
          case 'day':
            return (
              <View key={row.key} style={styles.day}>
                <Text style={[type.labelM, styles.dayText]} accessibilityRole="header">
                  {dayLabel(row.at, now)}
                </Text>
              </View>
            )
          case 'new':
            return (
              <View
                key={row.key}
                style={styles.divider}
                onLayout={(e) => {
                  at.current.newY = e.nativeEvent.layout.y
                  settle()
                }}
              >
                <View style={styles.rule} />
                <Text style={[type.labelL, styles.primary]} accessibilityRole="header">
                  {t('msg.newDivider')}
                </Text>
                <View style={styles.rule} />
              </View>
            )
          case 'message': {
            const { message } = row
            const author = message.own
              ? null
              : (conversation?.members.find((m) => m.id === message.authorId)?.fullName ??
                (group ? t('msg.someone') : name))
            return (
              <Bubble
                key={row.key}
                message={message}
                who={author ?? t('msg.youSaid')}
                author={group ? author : null}
                time={row.at ? format.time(row.at) : ''}
                first={row.first}
                last={row.last}
              />
            )
          }
        }
      })}
      {pending.map((p) => (
        <PendingBubble
          key={`p-${p.id}`}
          pending={p}
          onTryAgain={() => onTryAgain(p.id)}
          onDiscard={() => onDiscard(p.id)}
        />
      ))}
    </KeyboardChatScrollView>
  )
}

const MAINTAIN = { minIndexForVisible: 0 }

const styles = StyleSheet.create({
  // Few messages rest on the composer, not under the bar.
  list: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: space.md,
    paddingBottom: space.md,
  },
  hidden: { opacity: 0 },
  start: { textAlign: 'center', paddingVertical: space.md },
  day: { alignItems: 'center', paddingTop: space.lg },
  dayText: {
    color: color.onSurfaceVariant,
    backgroundColor: color.surfaceContainer,
    borderRadius: radius.full,
    overflow: 'hidden',
    paddingHorizontal: space.md,
    paddingVertical: 4,
  },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.lg },
  rule: { flex: 1, height: 1, backgroundColor: color.primary, opacity: 0.4 },
  older: { gap: space.sm, paddingVertical: space.md },
  skeleton: { height: 44, width: '60%', borderRadius: radius.lgInc },
  skMine: { alignSelf: 'flex-end' },
  muted: { color: color.onSurfaceVariant },
  primary: { color: color.primary },
})
