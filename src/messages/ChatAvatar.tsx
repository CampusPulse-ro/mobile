import { StyleSheet, View } from 'react-native'

import { Icon } from '@/components/Icon'
import { PersonMark } from '@/components/PersonMark'
import { color } from '@/theme'

/**
 * Who a conversation is with: a person's photo or initials, a group's mark, a pencil for notes to
 * self. The dot only where the row says "online" in words too.
 */
export function ChatAvatar({
  name,
  kind = 'private',
  url,
  fileId,
  online = false,
  size = 40,
}: {
  name: string
  kind?: 'private' | 'group' | 'self'
  url?: string
  fileId?: string
  online?: boolean
  size?: number
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      {kind === 'private' || url ? (
        <PersonMark name={name} url={url} fileId={fileId} size={size} />
      ) : (
        <View
          style={[
            styles.mark,
            { width: size, height: size, borderRadius: size / 2 },
            kind === 'self' ? styles.self : styles.group,
          ]}
        >
          <Icon
            name={kind === 'self' ? 'editSquare' : 'groups'}
            size={Math.round(size * 0.55)}
            color={kind === 'self' ? color.onTertiaryContainer : color.onSecondaryContainer}
          />
        </View>
      )}
      {online ? <View style={styles.online} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', justifyContent: 'center' },
  self: { backgroundColor: color.tertiaryContainer },
  group: { backgroundColor: color.secondaryContainer },
  online: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: color.surface,
    backgroundColor: color.success,
  },
})
