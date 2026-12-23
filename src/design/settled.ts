// `require`, so that the library's own source stays out of our type check.
const { PropsRegistryGarbageCollector } =
  require('react-native-reanimated/src/PropsRegistryGarbageCollector') as {
    PropsRegistryGarbageCollector: { registerInterval: () => void }
  }

/**
 * Reanimated 4.5.1 keeps an animation's last value for two seconds and hands it to React in
 * between. When JS doesn't run just then (busy, or the app left right after a tab change), the
 * value is dropped unseen and the next render draws the one from before the animation: the screen
 * stayed on the old tab (software-mansion/react-native-reanimated#10805).
 *
 * Without the collector the value stays with its view and goes over every render until the view is
 * gone, as before 4.3. Imported before anything animated mounts. Goes with Reanimated 4.5.3 or
 * later, which keeps a value until React has it.
 */
PropsRegistryGarbageCollector.registerInterval = () => {}

export {}
