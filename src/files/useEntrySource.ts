import { File } from 'expo-file-system'
import { useEffect, useState } from 'react'

import { dropScratchFile, scratchFileFor } from './store'
import { readPath, ZipError } from './zip'

/** A file inside a zip, for its viewer: ready (a scratch copy), or why it can't be opened. */
export type EntrySource =
  | { state: 'opening' }
  | { state: 'ready'; uri: string }
  | { state: 'failed'; reason: ZipError['reason'] }

/**
 * Takes one file out of a zip on the phone (`src`, the zip's copy; `path`, where it is inside)
 * into a scratch file for its viewer, deleted when the viewer closes.
 */
export function useEntrySource(src: string | null, path: string | null): EntrySource {
  const [source, setSource] = useState<EntrySource>({ state: 'opening' })
  useEffect(() => {
    if (!src || !path) return
    let live = true
    let made: File | null = null
    void (async () => {
      try {
        const bytes = readPath(await new File(src).bytes(), path)
        const name = path.split('/').pop() ?? 'file'
        made = scratchFileFor(`${src}::${path}`, name)
        made.write(bytes)
        if (live) setSource({ state: 'ready', uri: made.uri })
      } catch (error) {
        if (live)
          setSource({
            state: 'failed',
            reason: error instanceof ZipError ? error.reason : 'notZip',
          })
      }
    })()
    return () => {
      live = false
      if (made) dropScratchFile(made)
    }
  }, [src, path])
  return source
}
