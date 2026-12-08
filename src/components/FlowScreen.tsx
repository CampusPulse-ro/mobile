import type { ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { color, space } from '@/theme'

/**
 * A full-screen step flow with no app bar (sign-in, adding or changing an email, the personal
 * email offer): the surface edge to edge, the content clear of the status and navigation bars,
 * and the focused field kept above the keyboard. The flow draws its own way back.
 */
export function FlowScreen({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <KeyboardAwareScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl },
      ]}
      keyboardShouldPersistTaps="handled"
      bottomOffset={space.xl}
    >
      {children}
    </KeyboardAwareScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { flexGrow: 1, paddingHorizontal: space.xl, gap: space.xl },
})
