import * as DocumentPicker from 'expo-document-picker'
import { File, Paths } from 'expo-file-system'
import { useRouter } from 'expo-router'
import { useEffect, useState, type ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { WidgetPreview } from 'react-native-android-widget'
import PdfRendererView from 'react-native-pdf-renderer'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { List, ListItem, SectionTitle } from '@/components/List'
import { SwitchRow } from '@/components/Switch'
import { TextField } from '@/components/TextField'
import { BAR, TopAppBar } from '@/components/TopAppBar'
import { device, deviceAvailable } from '@/device'
import { haptic, type HapticKind } from '@/design/haptics'
import { color, radius, space, type } from '@/theme'
import { renderNextClass, updateNextClassWidget } from '@/widget/task'

/** The widget preview's size (dp): a 4 × 2 widget on a common launcher. */
const PREVIEW = { width: 340, height: 160 }

/** An instant `ms` from now (outside render: only called from a tap). */
function inMs(ms: number): number {
  return Date.now() + ms
}

/**
 * Profile → Native check (preview builds only): every native piece app 0.2.0 carries for later
 * steps, callable by hand, so the APK is checked on a phone before anything ships over the air on
 * top of it. Not a student-facing screen.
 */
export default function NativeCheck() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [log, setLog] = useState<string[]>([])
  const [pdf, setPdf] = useState<string | null>(null)
  // The Next class widget as the library draws it (what a home screen shows; its errors too).
  const [widget, setWidget] = useState<ReactElement | null>(null)
  // A sink on the machine the phone is plugged into (`scripts/upload-sink.mjs` + `adb reverse`);
  // plain HTTP, so only a local build reaches it (CONTRIBUTING → Calling the API).
  const [uploadUrl, setUploadUrl] = useState('http://127.0.0.1:8099/upload')
  const [share, setShare] = useState(() => device?.isShareTargetEnabled() ?? false)
  const say = (line: string) => setLog((l) => [line, ...l].slice(0, 30))
  const run = (name: string, fn: () => Promise<string | void> | string | void) => async () => {
    try {
      const out = await fn()
      say(`${name}: ${out ?? 'ok'}`)
    } catch (e) {
      say(`${name}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  useEffect(() => {
    if (!device) return
    const sub = device.addListener('onTransfer', (s) =>
      say(
        `upload ${s.id}: ${s.state} ${Math.round(s.sent / 1024)}/${Math.round(s.total / 1024)} KB ${s.status || ''}`,
      ),
    )
    return () => sub.remove()
  }, [])

  const testFile = () => {
    const f = new File(Paths.cache, 'campuspulse-check.txt')
    f.write(`CampusPulse native check ${new Date().toISOString()}\n`)
    return f
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + BAR }]}>
        <Text style={[type.bodyM, styles.muted]}>
          {deviceAvailable ? t('nativeCheck.about') : t('nativeCheck.missing')}
        </Text>
        <SectionTitle>{t('nativeCheck.files')}</SectionTitle>
        <List>
          <ListItem
            icon="draft"
            headline={t('nativeCheck.download')}
            onPress={run('downloads', async () => {
              const f = testFile()
              return device?.saveToDownloads(f.uri, 'campuspulse-check.txt', 'text/plain')
            })}
          />
          <ListItem
            icon="openInNew"
            headline={t('nativeCheck.openWith')}
            onPress={run('open with', async () =>
              device?.openWith(testFile().uri, 'text/plain', t('nativeCheck.openWith')),
            )}
          />
          <ListItem
            icon="description"
            headline={t('nativeCheck.pdf')}
            onPress={run('pdf', async () => {
              const r = await DocumentPicker.getDocumentAsync({
                type: 'application/pdf',
                copyToCacheDirectory: true,
              })
              if (r.canceled) return 'cancelled'
              setPdf(r.assets[0].uri)
              return r.assets[0].name
            })}
          />
          <ListItem
            icon="draft"
            headline={t('nativeCheck.scan')}
            onPress={run('scan', async () => {
              const r = await device?.scanDocument(10)
              if (!r || r.canceled) return 'cancelled'
              return `${r.pdf?.pageCount ?? 0} pages, ${r.pdf?.uri ?? 'no pdf'}`
            })}
          />
        </List>
        {pdf ? (
          <View style={styles.pdf}>
            <PdfRendererView
              style={styles.fill}
              source={pdf}
              distanceBetweenPages={8}
              maxZoom={5}
            />
          </View>
        ) : null}
        <SectionTitle>{t('nativeCheck.system')}</SectionTitle>
        <List>
          <SwitchRow
            label={t('nativeCheck.shareTarget')}
            checked={share}
            onChange={(on) => {
              device?.setShareTargetEnabled(on)
              setShare(device?.isShareTargetEnabled() ?? false)
            }}
          />
          <ListItem
            icon="history"
            headline={t('nativeCheck.shared')}
            onPress={run('shared', async () => {
              const r = await device?.takeSharedItems()
              return `${r?.files.length ?? 0} files ${r?.files.map((f) => f.name).join(', ') ?? ''} ${r?.text ?? ''}`
            })}
          />
          <ListItem
            icon="hourglassTop"
            headline={t('nativeCheck.countdown')}
            onPress={run('countdown', () =>
              String(
                device?.showCountdown({
                  id: 'check',
                  title: t('nativeCheck.countdown'),
                  text: t('nativeCheck.countdownText'),
                  endsAt: inMs(90_000),
                  deepLink: 'campuspulse://profile/native',
                }),
              ),
            )}
          />
          <ListItem
            icon="refresh"
            headline={t('nativeCheck.upload')}
            supporting={uploadUrl}
            onPress={run('upload', async () => {
              const f = new File(Paths.cache, 'campuspulse-upload.bin')
              f.write(new Uint8Array(3 * 1024 * 1024).fill(7))
              return device?.startUpload({
                id: `check-${inMs(0)}`,
                url: uploadUrl,
                fields: { note: 'campuspulse native check' },
                files: [
                  {
                    field: 'file',
                    uri: f.uri,
                    name: 'check.bin',
                    mimeType: 'application/octet-stream',
                  },
                ],
                title: t('nativeCheck.upload'),
              })
            })}
          />
          <ListItem
            icon="today"
            headline={t('nativeCheck.widget')}
            onPress={run('widget', async () => {
              setWidget(await renderNextClass(PREVIEW.height))
              await updateNextClassWidget()
            })}
          />
          <ListItem
            icon="checkCircle"
            headline={t('nativeCheck.haptics')}
            onPress={run('haptics', async () => {
              const kinds: HapticKind[] = [
                'selection',
                'toggleOn',
                'success',
                'reject',
                'longPress',
              ]
              for (const k of kinds) {
                haptic(k)
                await new Promise((r) => setTimeout(r, 400))
              }
            })}
          />
        </List>
        {widget ? (
          <View style={styles.widget}>
            <WidgetPreview renderWidget={() => widget} {...PREVIEW} />
          </View>
        ) : null}
        <TextField
          label={t('nativeCheck.uploadUrl')}
          value={uploadUrl}
          onChangeText={setUploadUrl}
          autoCapitalize="none"
          keyboardType="url"
        />
        <View style={styles.log} accessibilityLiveRegion="polite">
          {log.map((line, i) => (
            <Text key={i} style={[type.bodyS, styles.mono]}>
              {line}
            </Text>
          ))}
        </View>
      </ScrollView>
      <TopAppBar
        title={t('nativeCheck.title')}
        onBack={() => router.back()}
        backLabel={t('nav.back')}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.sm },
  muted: { color: color.onSurfaceVariant, marginTop: space.sm },
  pdf: {
    height: 360,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: color.surfaceContainerHighest,
  },
  fill: { flex: 1 },
  widget: { alignItems: 'center', marginTop: space.sm },
  log: { gap: 4, marginTop: space.md },
  mono: { color: color.onSurfaceVariant, fontFamily: 'monospace' },
})
