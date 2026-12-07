import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import PdfRendererView from 'react-native-pdf-renderer'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import PdfDom from '@/spike/PdfDom'
import { color, type } from '@/theme'

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(s)
}

/** S4: one PDF, two viewers: Android's PdfRenderer (native) and pdf.js in a DOM component. */
export default function PdfSpike() {
  const insets = useSafeAreaInsets()
  const [file, setFile] = useState<{ uri: string; size: number; name: string } | null>(null)
  const [mode, setMode] = useState<'native' | 'dom'>('native')
  const [report, setReport] = useState('')
  const [t0, setT0] = useState(0)

  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    })
    if (r.canceled) return
    const a = r.assets[0]
    setReport('')
    setT0(Date.now())
    setFile({ uri: a.uri, size: a.size ?? new File(a.uri).size ?? 0, name: a.name })
  }

  const readChunk = useCallback(
    async (offset: number, length: number) => {
      if (!file) return ''
      const handle = new File(file.uri).open()
      handle.offset = offset
      const bytes = handle.readBytes(length)
      handle.close()
      return toBase64(bytes)
    },
    [file],
  )
  const onReport = useCallback(async (text: string) => {
    console.log('SPIKE S4 dom', text)
    setReport(`dom: ${text}`)
  }, [])

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" onPress={() => void pick()} style={styles.button}>
          <Text style={[type.labelL, styles.onPrimary]}>{'Pick a PDF'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setReport('')
            setT0(Date.now())
            setMode(mode === 'native' ? 'dom' : 'native')
          }}
          style={styles.button}
        >
          <Text style={[type.labelL, styles.onPrimary]}>{mode}</Text>
        </Pressable>
      </View>
      <Text style={[type.bodyS, styles.muted]}>
        {file
          ? `${file.name}, ${(file.size / 1e6).toFixed(1)} MB. ${report}`
          : 'Pick a PDF from the phone.'}
      </Text>
      {file && mode === 'native' ? (
        <PdfRendererView
          key={file.uri + mode}
          style={styles.viewer}
          source={file.uri}
          distanceBetweenPages={8}
          maxZoom={5}
          onPageChange={(page, total) => {
            if (!report) {
              const ms = Date.now() - t0
              console.log('SPIKE S4 native', ms, total)
              setReport(`native: first page in ${ms} ms, ${total} pages`)
            }
            void page
          }}
        />
      ) : null}
      {file && mode === 'dom' ? (
        <View style={styles.viewer}>
          <PdfDom
            key={file.uri + mode}
            uri={file.uri}
            size={file.size}
            readChunk={readChunk}
            onReport={onReport}
            dom={{ useExpoDOMWebView: true, style: { flex: 1 } }}
          />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface, gap: 8, paddingHorizontal: 8 },
  bar: { flexDirection: 'row', gap: 8 },
  muted: { color: color.onSurfaceVariant },
  onPrimary: { color: color.onPrimary },
  button: {
    backgroundColor: color.primary,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  viewer: { flex: 1, backgroundColor: color.surfaceContainerHighest },
})
