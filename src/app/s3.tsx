import { useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Sheet, SheetScrollView } from '@/components/Sheet'
import { color, radius, type } from '@/theme'

/** S3: our sheet: a content-height one with a field, and a tall one with a long list and a field. */
export default function SheetSpike() {
  const insets = useSafeAreaInsets()
  const [short, setShort] = useState(false)
  const [tall, setTall] = useState(false)
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16 }]}>
      <Text style={[type.titleL, styles.ink]}>{'S3 · Sheet'}</Text>
      <Btn label="Short sheet (a field)" onPress={() => setShort(true)} />
      <Btn label="Tall sheet (a long list + a field)" onPress={() => setTall(true)} />
      <Sheet open={short} onClose={() => setShort(false)} closeLabel="Close">
        <View style={styles.sheetBody}>
          <Text style={[type.headlineS, styles.ink]}>{'Add a deadline'}</Text>
          <Field label="Title" autoFocus />
          <Field label="Notes" />
          <Btn label="Save" onPress={() => setShort(false)} />
        </View>
      </Sheet>
      <Sheet open={tall} onClose={() => setTall(false)} tall closeLabel="Close">
        <Text style={[type.headlineS, styles.ink, styles.pad]}>{'Pick a time'}</Text>
        <SheetScrollView contentContainerStyle={styles.list}>
          {Array.from({ length: 40 }, (_, i) => (
            <View key={i} style={styles.row}>
              <Text
                style={[type.bodyL, styles.ink]}
              >{`Tuesday ${8 + (i % 10)}:00, lab slot ${i + 1}`}</Text>
            </View>
          ))}
          <Field label="A field at the end of the list" />
        </SheetScrollView>
      </Sheet>
    </View>
  )
}

function Field({ label, autoFocus = false }: { label: string; autoFocus?: boolean }) {
  return (
    <View style={styles.field}>
      <Text style={[type.labelL, styles.muted]}>{label}</Text>
      <TextInput
        autoFocus={autoFocus}
        style={[type.bodyL, styles.input]}
        placeholderTextColor={color.onSurfaceVariant}
        accessibilityLabel={label}
      />
    </View>
  )
}

function Btn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.button}>
      <Text style={[type.labelL, { color: color.onPrimary }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface, padding: 16, gap: 16 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  pad: { paddingHorizontal: 24, paddingBottom: 8 },
  sheetBody: { padding: 24, paddingTop: 0, gap: 16 },
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 2 },
  row: { backgroundColor: color.surfaceContainer, padding: 16, borderRadius: radius.xs },
  field: { gap: 4 },
  input: {
    backgroundColor: color.surfaceContainerHigh,
    color: color.onSurface,
    borderRadius: radius.lg,
    paddingHorizontal: 16,
    minHeight: 56,
  },
  button: {
    backgroundColor: color.primary,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: 'center',
  },
})
