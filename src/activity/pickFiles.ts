/** A file picked on the phone, before it's sent: its size is null when the picker didn't say. */
export type StagedFile = { uri: string; name: string; size: number | null; mimeType: string }

export type PickOutcome =
  | { kind: 'picked'; files: StagedFile[] }
  | { kind: 'cancelled' }
  /** This app build has no file picker (its native module came with app 0.1.3). */
  | { kind: 'unavailable' }
  | { kind: 'failed' }

/**
 * The system file picker, for files to hand in. expo-document-picker is loaded only when the
 * student taps: on an app build without its native module, loading it throws, and a top-level
 * import would take the whole screen (in development, every route) down with it.
 */
export async function pickFiles(): Promise<PickOutcome> {
  const picker = await import('expo-document-picker').catch(() => null)
  if (!picker) return { kind: 'unavailable' }
  try {
    const result = await picker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true })
    if (result.canceled) return { kind: 'cancelled' }
    return {
      kind: 'picked',
      files: result.assets.map((asset) => ({
        uri: asset.uri,
        name: asset.name,
        size: asset.size ?? null,
        mimeType: asset.mimeType ?? 'application/octet-stream',
      })),
    }
  } catch {
    return { kind: 'failed' }
  }
}
