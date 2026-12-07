import {
  launchDocumentScannerAsync,
  ResultFormatOptions,
  ScannerModeOptions,
} from '@infinitered/react-native-mlkit-document-scanner'
import { File, Paths } from 'expo-file-system'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import * as ImagePicker from 'expo-image-picker'
import { PDFDocument } from 'pdf-lib'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { LoadingIndicator } from '@/components/Shape'
import { color, type } from '@/theme'

/** S9: Google's document scanner, and 20 photos → one PDF on the phone. */
export default function ScanSpike() {
  const insets = useSafeAreaInsets()
  const [lines, setLines] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const add = (s: string) => {
    console.log('SPIKE S9', s)
    setLines((l) => [...l, s])
  }

  const scan = async () => {
    try {
      const t0 = Date.now()
      const r = await launchDocumentScannerAsync({
        pageLimit: 20,
        galleryImportAllowed: true,
        scannerMode: ScannerModeOptions.FULL,
        resultFormats: ResultFormatOptions.PDF,
      })
      if (r.canceled || !r.pdf) {
        add('scanner: cancelled')
        return
      }
      const f = new File(r.pdf.uri)
      add(
        `scanner: ${r.pdf.pageCount} pages, ${((f.size ?? 0) / 1e6).toFixed(2)} MB, ${f.name}, ${Date.now() - t0} ms incl. scanning`,
      )
    } catch (e) {
      add(`scanner error: ${String(e)}`)
    }
  }

  const convert = async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 20,
      quality: 1,
    })
    if (picked.canceled) return
    setBusy(true)
    // How long the JS thread is ever blocked while converting (a 16 ms tick's worst delay).
    let worst = 0
    let last = Date.now()
    const tick = setInterval(() => {
      const now = Date.now()
      worst = Math.max(worst, now - last - 16)
      last = now
    }, 16)
    try {
      const t0 = Date.now()
      const pdf = await PDFDocument.create()
      let input = 0
      for (const a of picked.assets) {
        input += a.fileSize ?? 0
        const ctx = ImageManipulator.manipulate(a.uri)
        if ((a.width ?? 0) > 2000 || (a.height ?? 0) > 2000) {
          ctx.resize((a.width ?? 0) >= (a.height ?? 0) ? { width: 2000 } : { height: 2000 })
        }
        const image = await ctx.renderAsync()
        const out = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })
        const bytes = await new File(out.uri).bytes()
        const jpg = await pdf.embedJpg(bytes)
        const page = pdf.addPage([jpg.width, jpg.height])
        page.drawImage(jpg, { x: 0, y: 0, width: jpg.width, height: jpg.height })
        await new Promise((r) => setTimeout(r, 0))
      }
      const data = await pdf.save()
      const file = new File(Paths.cache, `photos-${Date.now()}.pdf`)
      file.write(data)
      add(
        `converted ${picked.assets.length} photos (${(input / 1e6).toFixed(1)} MB) → ${(data.length / 1e6).toFixed(2)} MB PDF in ${Date.now() - t0} ms; JS blocked at most ${worst} ms`,
      )
    } catch (e) {
      add(`convert error: ${String(e)}`)
    } finally {
      clearInterval(tick)
      setBusy(false)
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + 16, padding: 16, gap: 12 }}
    >
      <Text style={[type.titleL, styles.ink]}>{'S9 · Scanner + conversions'}</Text>
      <Pressable accessibilityRole="button" onPress={() => void scan()} style={styles.button}>
        <Text style={[type.labelL, styles.on]}>{'Scan a document'}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => void convert()}
        style={styles.button}
        disabled={busy}
      >
        <Text style={[type.labelL, styles.on]}>{'20 photos → one PDF'}</Text>
      </Pressable>
      {busy ? <LoadingIndicator label="Converting" /> : null}
      {lines.map((l, i) => (
        <Text key={i} style={[type.bodyM, styles.muted]}>
          {l}
        </Text>
      ))}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  on: { color: color.onPrimary },
  button: {
    backgroundColor: color.primary,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: 'center',
  },
})
