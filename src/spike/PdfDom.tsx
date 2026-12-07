'use dom'

import type { DOMProps } from 'expo/dom'
import { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs'

// pdf.js's "fake worker": parsing runs in this page's thread, no worker file to load.
;(globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = worker

/**
 * S4's web viewer: pdf.js in an Expo DOM component. The file reaches the WebView either by
 * fetching its `file://` URI, or in base64 chunks read by the app (`readChunk`).
 */
export default function PdfDom({
  uri,
  size,
  readChunk,
  onReport,
}: {
  uri: string
  size: number
  readChunk: (offset: number, length: number) => Promise<string>
  onReport: (text: string) => Promise<void>
  dom?: DOMProps
}) {
  const host = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState('loading…')

  useEffect(() => {
    let cancelled = false
    const t0 = performance.now()
    const say = (s: string) => {
      setStatus(s)
      void onReport(s)
    }
    void (async () => {
      let data: Uint8Array | null = null
      let how = 'fetch'
      try {
        const r = await fetch(uri)
        data = new Uint8Array(await r.arrayBuffer())
      } catch {
        how = 'chunks'
      }
      if (!data) {
        data = new Uint8Array(size)
        const CHUNK = 1 << 20
        for (let off = 0; off < size; off += CHUNK) {
          const b64 = await readChunk(off, Math.min(CHUNK, size - off))
          const bin = atob(b64)
          for (let i = 0; i < bin.length; i++) data[off + i] = bin.charCodeAt(i)
        }
      }
      const tBytes = performance.now()
      const doc = await pdfjs.getDocument({ data }).promise
      const tDoc = performance.now()
      for (let n = 1; n <= Math.min(3, doc.numPages); n++) {
        if (cancelled) return
        const page = await doc.getPage(n)
        const viewport = page.getViewport({
          scale:
            (window.devicePixelRatio * window.innerWidth) / page.getViewport({ scale: 1 }).width,
        })
        const canvas = document.createElement('canvas')
        canvas.width = viewport.width
        canvas.height = viewport.height
        canvas.style.width = '100%'
        canvas.style.display = 'block'
        canvas.style.marginBottom = '8px'
        host.current?.appendChild(canvas)
        await page.render({ canvas, viewport }).promise
        if (n === 1) {
          const tFirst = performance.now()
          say(
            `${how}: bytes ${(tBytes - t0).toFixed(0)} ms, parse ${(tDoc - tBytes).toFixed(0)} ms, first page ${(tFirst - t0).toFixed(0)} ms total, ${doc.numPages} pages`,
          )
        }
      }
    })().catch((e: unknown) => say(`error: ${String(e)}`))
    return () => {
      cancelled = true
    }
  }, [uri, size, readChunk, onReport])

  return (
    <div style={{ background: '#23262d', minHeight: '100vh' }}>
      <p style={{ color: '#e4e5f0', font: '14px sans-serif', margin: 8 }}>{status}</p>
      <div ref={host} />
    </div>
  )
}
