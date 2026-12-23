import { scheduleOnUI } from 'react-native-worklets'

/** What an animated view's style knows: `current(true)` writes its value again, on the UI thread. */
type Handle = { styleUpdaterContainer?: { current?: (force: boolean) => void } }
type Collector = {
  viewsMap: Map<number, { _animatedStyles: Handle[]; _animatedProps: Handle[] }>
  syncPropsBackToReact: () => void
}

// `require`, so that the library's own source stays out of our type check.
const { PropsRegistryGarbageCollector: collector } =
  require('react-native-reanimated/src/PropsRegistryGarbageCollector') as {
    PropsRegistryGarbageCollector: Collector
  }

/** The collector comes every 500 ms; a value is safe as long as it comes within a second. */
const LATE = 900

/**
 * Reanimated 4.5.1 hands an animation's last value to React when it is one second old, and drops it
 * when it is two. When JS doesn't run in between (busy, or the app left right after a tab change), a
 * value is dropped that React never got, and the next render draws the one from before the
 * animation: the screen stayed on the old tab (software-mansion/react-native-reanimated#10805).
 *
 * So when the collector comes late, it collects nothing: every animated view writes its value
 * again, which makes it new, and the next rounds hand it over. Imported before anything animated
 * mounts. Goes with Reanimated 4.5.3 or later, which keeps a value until React has it.
 *
 * Don't just stop the collector: React also needs the last value when a render that began during
 * the animation lands after its last frame. Without it, a page stayed half faded in.
 */
const collect = collector.syncPropsBackToReact
let last = 0
collector.syncPropsBackToReact = () => {
  const now = performance.now()
  const late = now - last > LATE
  last = now
  if (!late) {
    collect.call(collector)
    return
  }
  // A style can be on several views: once is enough.
  const handles = new Set<Handle>()
  for (const view of collector.viewsMap.values())
    for (const handle of [...view._animatedStyles, ...view._animatedProps]) handles.add(handle)
  for (const { styleUpdaterContainer } of handles)
    if (styleUpdaterContainer?.current) scheduleOnUI(styleUpdaterContainer.current, true)
}
