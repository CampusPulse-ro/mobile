import * as Clipboard from 'expo-clipboard'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { AccessibilityInfo, Share, StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  FadeIn,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Path } from 'react-native-svg'

import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { LoadingIndicator } from '@/components/Shape'
import { useSnackbar } from '@/components/Snackbar'
import { Text } from '@/components/Text'
import { springs } from '@/design/motion'
import { useDateTimeFormat } from '@/i18n/format'
import { color, radius, space, type } from '@/theme'

import { countWords } from '../checks'
import { useAssignmentText } from '../text'
import { receiptText, type HandIn, type HandInStep } from './handIns'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** The receipt's check, drawn in 0.4 s (`DrawnCheck`), the receipt rising 8 dp beneath it. */
function DrawnCheck() {
  const drawn = useSharedValue(0)
  useEffect(() => {
    drawn.set(withTiming(1, { duration: 400, easing: Easing.out(Easing.cubic) }))
  }, [drawn])
  const props = useAnimatedProps(() => ({ strokeDashoffset: 30 * (1 - drawn.get()) }))
  return (
    <Svg width={48} height={48} viewBox="0 0 48 48" accessible={false}>
      <Circle cx={24} cy={24} r={22} fill={color.primaryContainer} />
      <AnimatedPath
        d="M14 25 L21 32 L34 17"
        stroke={color.onPrimaryContainer}
        strokeWidth={4}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeDasharray={30}
        animatedProps={props}
      />
    </Svg>
  )
}

/**
 * The three steps while a hand-in goes (`mobile-d/04` §4.6): uploading with its percentage (and
 * Stop), handing in, checking with Campus Virtual. Each is one line with the shape loader while it
 * runs, a check once past.
 */
export function HandInSteps({ job, onStop }: { job: HandIn; onStop: () => void }) {
  const { t } = useTranslation()
  if (job.step === 'stopping')
    return (
      <Animated.View entering={FadeIn.duration(150)} style={styles.steps}>
        <View style={styles.step} accessibilityLiveRegion="polite">
          <View style={styles.stepIcon}>
            <LoadingIndicator size={24} contained={false} tint={color.primary} />
          </View>
          <Text style={[type.bodyL, styles.ink, styles.flex]}>{t('assign.send.stopping')}</Text>
        </View>
      </Animated.View>
    )
  // Without new files nothing is uploaded: handing in, then checking.
  const order = (
    job.uploads > 0 ? ['uploading', 'handingIn', 'checking'] : ['handingIn', 'checking']
  ) as HandInStep[]
  const at = order.indexOf(job.step)
  const percent = job.total > 0 ? Math.min(100, Math.round((job.sent / job.total) * 100)) : null
  const labelOf = (step: HandInStep) =>
    step === 'uploading' && job.waiting
      ? t('assign.send.waiting')
      : step === 'uploading'
        ? percent !== null && job.step === 'uploading'
          ? t('assign.send.uploadingPercent', { percent })
          : t('assign.send.uploading')
        : step === 'handingIn'
          ? job.drafts
            ? t('assign.send.savingDraft')
            : t('assign.send.handingIn')
          : t('assign.send.checking')
  const labels = order.map(labelOf)
  return (
    <Animated.View entering={FadeIn.duration(150)} style={styles.steps}>
      {labels.map((label, i) => (
        <View key={label} style={styles.step} accessibilityLiveRegion="polite">
          <View style={styles.stepIcon}>
            {i < at ? (
              <Icon name="check" size={20} color={color.primary} />
            ) : i === at ? (
              <LoadingIndicator size={24} contained={false} tint={color.primary} />
            ) : (
              <View style={styles.dot} />
            )}
          </View>
          <Text style={[type.bodyL, i <= at ? styles.ink : styles.muted, styles.flex]}>
            {label}
          </Text>
          {i === 0 && job.step === 'uploading' && job.stoppable ? (
            <Button label={t('assign.send.stop')} variant="text" size="sm" onPress={onStop} />
          ) : null}
        </View>
      ))}
    </Animated.View>
  )
}

/**
 * The receipt, from Campus Virtual's re-read: the drawn check, when, what Campus Virtual has, and
 * Copy / Share receipt (with each file's SHA-256 when it went from this phone). Announced once.
 */
export function ReceiptCard({ job, onDone }: { job: HandIn; onDone: () => void }) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const format = useDateTimeFormat()
  const snackbar = useSnackbar()
  const receipt = job.receipt
  const rise = useSharedValue(8)
  useEffect(() => {
    rise.set(withDelay(150, withSpring(0, springs.spatialFast)))
  }, [rise])
  const when = receipt ? `${format.dayMonth(receipt.at)}, ${format.time(receipt.at)}` : ''
  const title = job.drafts
    ? t('assign.send.draftAt', { when })
    : t('assign.send.handedInAt', { when })
  const words = receipt?.text ? countWords(receipt.text) : 0
  // Text alone: "has your text", not "has 0 files, and your text".
  const textOnly = words > 0 && receipt?.files.length === 0
  const has = textOnly
    ? t('assign.send.cvHasText', { count: words })
    : t('assign.send.cvHas', { count: receipt?.files.length ?? 0 })
  const since = job.leftover ? t('assign.send.leftover') : null
  useEffect(() => {
    if (receipt)
      AccessibilityInfo.announceForAccessibility(
        [`${title}. ${has}`, since].filter(Boolean).join(' '),
      )
  }, [receipt, title, has, since])
  if (!receipt) return null
  const plain = receiptText(job, {
    title: t('assign.send.receiptTitle'),
    assignment: t('assign.send.receiptAssignment', { name: job.name }),
    when: title,
    files: has,
    text: words > 0 && !textOnly ? t('assign.send.receiptText', { count: words }) : null,
  })
  return (
    <Animated.View style={[styles.receipt, { transform: [{ translateY: rise }] }]}>
      <View style={styles.head}>
        <DrawnCheck />
        <View style={styles.flex}>
          <Text style={[type.titleM, styles.ink]} accessibilityRole="header">
            {title}
          </Text>
          <Text style={[type.bodyM, styles.muted]}>{has}</Text>
        </View>
      </View>
      {receipt.files.map((f) => (
        <View key={f.name} style={styles.file}>
          <Icon name="checkCircle" size={18} color={color.primary} />
          <Text style={[type.bodyM, styles.ink, styles.flex]} numberOfLines={2}>
            {f.name}
          </Text>
          <Text style={[type.bodyS, styles.muted]}>{text.size(f.bytes)}</Text>
        </View>
      ))}
      {words > 0 && !textOnly ? (
        <Text style={[type.bodyM, styles.muted]}>
          {t('assign.send.receiptText', { count: words })}
        </Text>
      ) : null}
      {since ? <Text style={[type.bodyM, styles.ink]}>{since}</Text> : null}
      {job.tooLate ? (
        <Text style={[type.bodyS, styles.muted]}>{t('assign.send.tooLate')}</Text>
      ) : null}
      {Object.keys(job.hashes).length > 0 ? (
        <Text style={[type.bodyS, styles.muted]}>
          {t(job.drafts ? 'assign.send.hashesNoteDraft' : 'assign.send.hashesNote')}
        </Text>
      ) : null}
      <View style={styles.buttons}>
        <Button
          label={t('assign.send.copy')}
          icon="contentCopy"
          variant="tonal"
          size="sm"
          onPress={() =>
            void Clipboard.setStringAsync(plain)
              .then(() => snackbar(t('assign.send.copied')))
              .catch(() => snackbar(t('file.notCopied')))
          }
        />
        <Button
          label={t('assign.send.share')}
          icon="share"
          variant="tonal"
          size="sm"
          onPress={() => void Share.share({ message: plain }).catch(() => undefined)}
        />
        <Button label={t('assign.send.done')} variant="text" size="sm" onPress={onDone} />
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  steps: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 40 },
  stepIcon: { width: 24, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.outlineVariant },
  flex: { flex: 1 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  receipt: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lgInc,
    backgroundColor: color.surfaceContainer,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  file: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
})
