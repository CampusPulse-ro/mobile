import { useCallback, useState } from 'react'
import { useFrameCallback, useSharedValue } from 'react-native-reanimated'

export interface FrameReport {
  frames: number
  /** The display's frame period (the median gap), ms. */
  period: number
  /** Frames the display had time for but the UI thread didn't draw. */
  dropped: number
  /** The longest gap, ms. */
  worst: number
  /** Mean frames per second over the window. */
  fps: number
}

export function summarise(deltas: number[]): FrameReport {
  if (deltas.length < 2) return { frames: deltas.length, period: 0, dropped: 0, worst: 0, fps: 0 }
  const sorted = [...deltas].sort((a, b) => a - b)
  const period = sorted[Math.floor(sorted.length / 2)]
  let dropped = 0
  for (const d of deltas) dropped += Math.max(0, Math.round(d / period) - 1)
  const total = deltas.reduce((a, b) => a + b, 0)
  return {
    frames: deltas.length,
    period,
    dropped,
    worst: sorted[sorted.length - 1],
    fps: (deltas.length * 1000) / total,
  }
}

/**
 * Records the UI thread's frame gaps between `start()` and `stop()` (Reanimated's frame callback,
 * which runs once per frame the UI thread draws).
 */
export function useFrameMeter() {
  const deltas = useSharedValue<number[]>([])
  const on = useSharedValue(false)
  const [report, setReport] = useState<FrameReport | null>(null)

  const frames = useFrameCallback((info) => {
    'worklet'
    if (!on.value || info.timeSincePreviousFrame == null) return
    deltas.value.push(info.timeSincePreviousFrame)
  }, false)

  const start = useCallback(() => {
    deltas.value = []
    on.value = true
    frames.setActive(true)
  }, [deltas, on, frames])

  const stop = useCallback(
    (then?: (r: FrameReport) => void) => {
      on.value = false
      frames.setActive(false)
      // A shared value read on the JS thread is a synchronous copy from the UI thread.
      const r = summarise(deltas.value.slice())
      setReport(r)
      then?.(r)
    },
    [deltas, on, frames],
  )

  return { start, stop, report }
}

export const fmt = (r: FrameReport | null) =>
  r
    ? `${r.frames} frames, ${r.fps.toFixed(0)} fps, period ${r.period.toFixed(1)} ms, dropped ${r.dropped}, worst ${r.worst.toFixed(0)} ms`
    : '—'
