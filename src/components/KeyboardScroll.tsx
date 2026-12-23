import type { Ref } from 'react'
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewProps,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller'

export type KeyboardScrollRef = KeyboardAwareScrollViewRef

/**
 * A page with fields: it scrolls so that the one being filled in stays above the keyboard. In the
 * library's default mode (1.21.9), once a field near the end was filled in, every dialog that
 * closed took the page back to that field, away from what had gone wrong at the top.
 */
export const KeyboardScroll = (
  props: KeyboardAwareScrollViewProps & { ref?: Ref<KeyboardScrollRef> },
) => <KeyboardAwareScrollView mode="layout" {...props} />
