import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect } from 'react'
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Icon } from '@/components/Icon'
import { useLandingFade } from '@/flight/FlightHost'
import { flights, measure } from '@/flight/store'
import { autoClose } from '@/spike/autoClose'
import { color, type } from '@/theme'

/** S1's destination: lands under the flight, closes back into its row. */
export default function FlightDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const body = useLandingFade()

  const close = async () => {
    const rect = await measure(flights.view(`s1-${id}`))
    flights.close({ pop: () => router.back(), rect, fill: color.surfaceContainer })
  }

  useEffect(() => {
    autoClose.set(() => void close())
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void close()
      return true
    })
    return () => {
      sub.remove()
      autoClose.set(null)
    }
  })

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]} onLayout={() => flights.land()}>
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => void close()}
          style={styles.back}
        >
          <Icon name="arrowBack" color={color.onSurface} />
        </Pressable>
        <Text style={[type.titleL, styles.ink]}>{`Row ${id}`}</Text>
      </View>
      <Animated.View style={[styles.body, body]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[type.headlineS, styles.ink]}>{'Lab 6: Mutation testing report'}</Text>
          <Text style={[type.bodyL, styles.primary]}>{'Due Mon 14 Dec, 23:59, in 7 days'}</Text>
          {Array.from({ length: 12 }, (_, i) => (
            <Text key={i} style={[type.bodyM, styles.muted]}>
              {
                'Write a short report on the mutation testing of your project: which mutants survived, why, and what tests you added to kill them.'
              }
            </Text>
          ))}
        </ScrollView>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  bar: { flexDirection: 'row', alignItems: 'center', height: 64, gap: 8, paddingHorizontal: 4 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  content: { padding: 16, gap: 12 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  primary: { color: color.primary },
})
