import { Image } from 'expo-image'
import { StyleSheet, View } from 'react-native'

import { color } from '@/theme'

import { initialsOf } from './Avatar'
import { Icon } from './Icon'
import { Text } from './Text'

/** A person's photo (`url`, a short-lived link; kept by its file), else their initials. */
export function PersonMark({
  name,
  url,
  fileId,
  size = 40,
}: {
  name: string
  url?: string
  fileId?: string
  size?: number
}) {
  const shape = { width: size, height: size, borderRadius: size / 2 }
  return (
    <View
      style={[styles.mark, shape]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {name ? (
        <Text
          style={[styles.initials, { fontSize: Math.round(size * 0.36) }]}
          maxFontSizeMultiplier={1}
        >
          {initialsOf(name)}
        </Text>
      ) : (
        <Icon name="person" size={Math.round(size * 0.5)} color={color.onSurfaceVariant} />
      )}
      {url ? (
        <Image
          source={{ uri: url, cacheKey: fileId }}
          style={[StyleSheet.absoluteFill, shape]}
          contentFit="cover"
          transition={150}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  mark: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: color.surfaceContainerHighest,
  },
  initials: {
    fontFamily: 'RobotoFlex-Medium',
    color: color.onSurfaceVariant,
    includeFontPadding: false,
  },
})
