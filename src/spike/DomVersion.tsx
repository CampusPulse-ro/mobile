'use dom'

import type { DOMProps } from 'expo/dom'

/** S6: a DOM component whose text changes in an EAS Update (v1 in the APK). */
export default function DomVersion({ stamp }: { stamp: string; dom?: DOMProps }) {
  return (
    <div style={{ background: '#17191f', color: '#e4e5f0', font: '16px sans-serif', padding: 12 }}>
      {`DOM component v2 (from an EAS Update) (${stamp}), ${navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] ?? ''}`}
    </div>
  )
}
