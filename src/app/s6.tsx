import * as Updates from 'expo-updates'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'

import DomVersion from '@/spike/DomVersion'
import { texToSvg } from '@/spike/math'
import { color, type } from '@/theme'

const FORMULAS = [
  'E = mc^2',
  '\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}',
  '\\sum_{k=1}^{n} k^2 = \\frac{n(n+1)(2n+1)}{6}',
  'H(s) = \\frac{\\omega_n^2}{s^2 + 2\\zeta\\omega_n s + \\omega_n^2}',
  '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}^{-1} = \\frac{1}{ad-bc}\\begin{pmatrix} d & -b \\\\ -c & a \\end{pmatrix}',
  'f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!}(x-a)^n',
  '\\nabla \\times \\mathbf{E} = -\\frac{\\partial \\mathbf{B}}{\\partial t}',
  'P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)}',
]

/** S6: a DOM component that an EAS Update changes, and 40 formulas drawn natively. */
export default function DomMathSpike() {
  const insets = useSafeAreaInsets()
  const [run, setRun] = useState(0)
  const result = useMemo(() => {
    if (run === 0) return null
    const t0 = Date.now()
    const svgs = Array.from({ length: 40 }, (_, i) => texToSvg(FORMULAS[i % FORMULAS.length]))
    const ms = Date.now() - t0
    console.log('SPIKE S6 math', ms)
    return { svgs, ms }
  }, [run])
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + 16, padding: 16, gap: 12 }}
    >
      <Text style={[type.titleL, styles.ink]}>{'S6 · DOM + MathJax'}</Text>
      <Text
        style={[type.bodyS, styles.muted]}
      >{`update ${Updates.updateId ?? 'embedded'} · channel ${Updates.channel ?? '—'} · runtime ${Updates.runtimeVersion ?? '—'}`}</Text>
      <View style={styles.dom}>
        <DomVersion
          stamp={Updates.updateId?.slice(0, 8) ?? 'embedded'}
          dom={{ useExpoDOMWebView: true, style: { height: 60 } }}
        />
      </View>
      <Pressable accessibilityRole="button" onPress={() => setRun(run + 1)} style={styles.button}>
        <Text style={[type.labelL, { color: color.onPrimary }]}>{'Render 40 formulas'}</Text>
      </Pressable>
      {result ? (
        <Text
          style={[type.bodyM, styles.muted]}
        >{`40 formulas (TeX → SVG) in ${result.ms} ms`}</Text>
      ) : null}
      {result?.svgs.map((xml, i) => (
        <SvgXml key={i} xml={xml} color={color.onSurface} />
      ))}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  dom: { height: 60, borderRadius: 12, overflow: 'hidden' },
  button: {
    backgroundColor: color.primary,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: 'center',
  },
})
