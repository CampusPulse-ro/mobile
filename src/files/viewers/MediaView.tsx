import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio'
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { Button, IconButton } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { color, radius, space, type } from '@/theme'

import { placeIn, rememberPlace } from '../store'
import { goOn, movedTo, newStream } from './stream'

/** "12:31", "1:02:05". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** Moves a video to a second (outside a component: a player from a hook isn't changed in place). */
function seek(player: VideoPlayer, seconds: number) {
  player.currentTime = seconds
}

/** Where to offer to continue from: the remembered second, past the first 10 and the last 10. */
function resumeAt(fileId: string): number | null {
  const at = placeIn(fileId)
  return at !== null && at > 10 ? at : null
}

/** A remembered position every 5 seconds of playing; cleared at the end. */
function remember(fileId: string, seconds: number, duration: number) {
  if (Math.floor(seconds) % 5 !== 0) return
  rememberPlace(fileId, seconds > 10 && (!duration || seconds < duration - 10) ? seconds : null)
}

function ContinueChip({
  at,
  onContinue,
  onDismiss,
}: {
  at: number
  onContinue: () => void
  onDismiss: () => void
}) {
  const { t } = useTranslation()
  return (
    <View style={styles.resume}>
      <Button
        label={t('file.continueFrom', { time: clock(at) })}
        variant="tonal"
        onPress={onContinue}
      />
      <IconButton icon="close" label={t('file.startOver')} variant="tonal" onPress={onDismiss} />
    </View>
  )
}

/**
 * A video (`expo-video`): native controls, full screen and picture-in-picture. Played from the
 * phone's copy, or streamed through a link; a link lives 10 minutes, so when the player fails on
 * an expired one it gets a new link and goes on from the same second, as it was (playing or not).
 */
export function VideoFile({
  fileId,
  uri,
  renew,
  top,
  onFailed,
}: {
  fileId: string
  uri: string
  renew: (() => Promise<string>) | null
  top: number
  onFailed: () => void
}) {
  const insets = useSafeAreaInsets()
  const player = useVideoPlayer({ uri }, (p) => {
    p.timeUpdateEventInterval = 1
  })
  const [resume, setResume] = useState(() => resumeAt(fileId))
  const last = useRef(newStream())

  useEffect(() => {
    const recover = async () => {
      const on = await goOn(last.current, renew, async (link, from, play) => {
        await player.replaceAsync({ uri: link })
        seek(player, from)
        if (play) player.play()
      })
      if (!on) onFailed()
    }
    const subscriptions = [
      player.addListener('timeUpdate', ({ currentTime }) => {
        movedTo(last.current, currentTime)
        remember(fileId, currentTime, player.duration)
      }),
      player.addListener('playingChange', ({ isPlaying }) => {
        // Stopped while it loads, or by an error: it still means to play, with a new link too.
        if (isPlaying) last.current.playing = true
        else if (player.status === 'readyToPlay' && !last.current.renewing)
          last.current.playing = false
        if (isPlaying) setResume(null)
      }),
      player.addListener('statusChange', ({ status }) => {
        if (status === 'error') void recover()
      }),
      player.addListener('playToEnd', () => rememberPlace(fileId, null)),
    ]
    return () => subscriptions.forEach((s) => s.remove())
  }, [player, fileId, renew, onFailed])

  return (
    <View style={[styles.canvas, { paddingTop: top, paddingBottom: insets.bottom }]}>
      <VideoView
        player={player}
        style={styles.fill}
        nativeControls
        contentFit="contain"
        allowsPictureInPicture
        fullscreenOptions={{ enable: true }}
      />
      {resume !== null ? (
        <View style={[styles.resumeAt, { top: top + space.sm }]}>
          <ContinueChip
            at={resume}
            onContinue={() => {
              seek(player, resume)
              player.play()
              setResume(null)
            }}
            onDismiss={() => setResume(null)}
          />
        </View>
      ) : null}
    </View>
  )
}

const SPEEDS = [1, 1.25, 1.5, 2, 0.75] as const

/**
 * A recording (`expo-audio`) with our player: play and pause, back and forward 10 s, a scrubber,
 * the speed (1×, 1.25×, 1.5×, 2×, 0.75×), and the phone's lock-screen controls, so a recorded
 * lecture plays with the screen off. An expired link is replaced as for video.
 */
export function AudioFile({
  fileId,
  name,
  uri,
  renew,
  onFailed,
}: {
  fileId: string
  name: string
  uri: string
  renew: (() => Promise<string>) | null
  onFailed: () => void
}) {
  const { t } = useTranslation()
  const player = useAudioPlayer({ uri }, { updateInterval: 500 })
  const status = useAudioPlayerStatus(player)
  const [resume, setResume] = useState(() => resumeAt(fileId))
  const [speed, setSpeed] = useState(0)
  const last = useRef(newStream())

  useEffect(() => {
    void setAudioModeAsync({ shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(
      () => undefined,
    )
    player.setActiveForLockScreen(true, { title: name })
    return () => {
      // On leaving, the hook may have released the player first: its notification goes with it.
      try {
        player.setActiveForLockScreen(false)
      } catch {
        // released already
      }
    }
  }, [player, name])

  // Where it is, kept for a new link and for next time. From the events themselves: an error comes
  // with one of them, and the next already says there is none.
  useEffect(() => {
    const recover = async () => {
      const on = await goOn(last.current, renew, async (link, from, play) => {
        player.replace({ uri: link })
        await player.seekTo(from)
        if (play) player.play()
      })
      if (!on) onFailed()
    }
    const subscription = player.addListener('playbackStatusUpdate', (now) => {
      if (now.error) {
        void recover()
        return
      }
      // Idle: stopped by an error, or not begun.
      if (now.playbackState === 'idle' || last.current.renewing) return
      movedTo(last.current, now.currentTime)
      last.current.playing = now.playing
      if (now.playing) remember(fileId, now.currentTime, now.duration)
      if (now.didJustFinish) rememberPlace(fileId, null)
    })
    return () => subscription.remove()
  }, [player, fileId, renew, onFailed])

  const toggle = () => {
    if (status.playing) player.pause()
    else {
      if (status.duration > 0 && status.currentTime >= status.duration - 0.5) void player.seekTo(0)
      player.play()
      setResume(null)
    }
  }
  const skip = (by: number) =>
    void player.seekTo(Math.min(status.duration || 0, Math.max(0, status.currentTime + by)))
  const nextSpeed = () => {
    const next = (speed + 1) % SPEEDS.length
    setSpeed(next)
    player.setPlaybackRate(SPEEDS[next])
  }

  return (
    <View style={styles.audio}>
      <View style={styles.art}>
        <Icon name="audioFile" size={56} color={color.onSecondaryContainer} />
      </View>
      <Text style={[type.titleL, styles.ink, styles.center]} numberOfLines={3}>
        {name}
      </Text>
      {resume !== null ? (
        <ContinueChip
          at={resume}
          onContinue={() => {
            void player.seekTo(resume)
            player.play()
            setResume(null)
          }}
          onDismiss={() => setResume(null)}
        />
      ) : null}
      <Scrubber
        position={status.currentTime}
        duration={status.duration}
        onSeek={(to) => void player.seekTo(to)}
      />
      <View style={styles.controls}>
        <IconButton icon="replay10" label={t('file.back10')} size="lg" onPress={() => skip(-10)} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={status.playing ? t('file.pause') : t('file.play')}
          onPress={toggle}
          style={styles.play}
        >
          <Icon name={status.playing ? 'pause' : 'playArrow'} size={36} color={color.onPrimary} />
        </Pressable>
        <IconButton
          icon="forward10"
          label={t('file.forward10')}
          size="lg"
          onPress={() => skip(10)}
        />
      </View>
      <Button
        label={t('file.speed', { speed: SPEEDS[speed] })}
        icon="speed"
        variant="text"
        onPress={nextSpeed}
        accessibilityHint={t('file.speedHint')}
      />
    </View>
  )
}

/** The recording's timeline: drag or tap to seek; TalkBack moves it 10 s at a time. */
function Scrubber({
  position,
  duration,
  onSeek,
}: {
  position: number
  duration: number
  onSeek: (seconds: number) => void
}) {
  const { t } = useTranslation()
  const width = useSharedValue(0)
  const dragging = useSharedValue(-1)
  const [shown, setShown] = useState<number | null>(null)
  const share = duration > 0 ? Math.min(1, position / duration) : 0
  const at = useSharedValue(share)
  useEffect(() => {
    at.set(share)
  }, [share, at])

  const seekShare = (s: number) => {
    setShown(null)
    if (duration > 0) onSeek(s * duration)
  }
  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => {
      dragging.set(Math.min(1, Math.max(0, e.x / Math.max(1, width.get()))))
    })
    .onUpdate((e) => {
      const s = Math.min(1, Math.max(0, e.x / Math.max(1, width.get())))
      dragging.set(s)
      scheduleOnRN(setShown, s)
    })
    .onFinalize(() => {
      const s = dragging.get()
      dragging.set(-1)
      if (s >= 0) {
        at.set(s)
        scheduleOnRN(seekShare, s)
      }
    })
  const fill = useAnimatedStyle(() => {
    const s = dragging.get() >= 0 ? dragging.get() : at.get()
    return { width: `${s * 100}%` }
  })
  const thumb = useAnimatedStyle(() => {
    const s = dragging.get() >= 0 ? dragging.get() : at.get()
    return { transform: [{ translateX: s * width.get() - 8 }] }
  })
  const now = shown !== null ? shown * duration : position
  return (
    <View style={styles.scrubber}>
      <GestureDetector gesture={pan}>
        <View
          style={styles.track}
          onLayout={(e) => width.set(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('file.position')}
          accessibilityValue={{
            text: t('file.positionOf', { at: clock(now), of: clock(duration) }),
          }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) =>
            onSeek(
              Math.min(
                duration,
                Math.max(0, position + (e.nativeEvent.actionName === 'increment' ? 10 : -10)),
              ),
            )
          }
        >
          <View style={styles.rail} />
          <Animated.View style={[styles.done, fill]} />
          <Animated.View style={[styles.thumb, thumb]} />
        </View>
      </GestureDetector>
      {/* The slider says both already. */}
      <View style={styles.times} importantForAccessibility="no-hide-descendants">
        <Text style={[type.labelM, styles.muted]}>{clock(now)}</Text>
        <Text style={[type.labelM, styles.muted]}>{duration > 0 ? clock(duration) : '–:––'}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  canvas: { flex: 1, backgroundColor: color.surfaceContainerLowest },
  fill: { flex: 1 },
  resume: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    padding: space.xs,
    borderRadius: radius.full,
    backgroundColor: color.surfaceContainerHigh,
  },
  resumeAt: { position: 'absolute', alignSelf: 'center' },
  audio: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xl,
    paddingHorizontal: space.xl,
  },
  art: {
    width: 144,
    height: 144,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.secondaryContainer,
  },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  center: { textAlign: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: space.xl },
  play: {
    width: 72,
    height: 72,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.primary,
  },
  scrubber: { alignSelf: 'stretch', gap: space.xs },
  track: { height: 32, justifyContent: 'center' },
  rail: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: color.surfaceContainerHighest,
  },
  done: {
    position: 'absolute',
    left: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: color.primary,
  },
  thumb: {
    position: 'absolute',
    left: 0,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: color.primary,
  },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
})
