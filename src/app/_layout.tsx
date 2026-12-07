import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { ReducedMotionConfig, ReduceMotion } from 'react-native-reanimated'

import { FlightHost } from '@/flight/FlightHost'
import { color } from '@/theme'

/** The spike build (issue #76): a list of the nine spikes, each its own screen. Throwaway. */
export default function SpikeLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
        <ReducedMotionConfig mode={ReduceMotion.System} />
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: color.surface },
            animation: 'none',
          }}
        />
        <FlightHost />
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: color.surface } })
