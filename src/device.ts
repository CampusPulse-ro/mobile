/**
 * CampusPulse's own native module (modules/device/android), behind the capability guard: an older
 * app binary without it (or iOS, which has fallbacks only) gets `available: false` instead of a
 * crash, and the screen offers its fallback ("Update the app to…", the share sheet).
 */
import { requireOptionalNativeModule } from 'expo'

/** What an event listener returns: `remove()` stops listening. */
export interface Subscription {
  remove(): void
}

export interface SharedFile {
  uri: string
  name: string
  mimeType: string
  size: number
}

export interface UploadState {
  id: string | null
  state: 'enqueued' | 'running' | 'succeeded' | 'failed' | 'blocked' | 'cancelled'
  sent: number
  total: number
  status: number
  body: string | null
  error: string | null
}

interface Native {
  saveToDownloads(source: string, name: string, mimeType: string): Promise<string>
  contentUriFor(fileUri: string): string
  openWith(fileUri: string, mimeType: string, chooserTitle: string): Promise<void>
  /** Google's document scanner; a PDF (and the pages as JPEGs), or `canceled`. */
  scanDocument(
    pageLimit: number,
  ): Promise<
    | { canceled: true }
    | { canceled: false; pdf: { uri: string; pageCount: number } | null; pages: string[] }
  >
  setShareTargetEnabled(enabled: boolean): void
  isShareTargetEnabled(): boolean
  takeSharedItems(): Promise<{ files: SharedFile[]; text: string | null }>
  showCountdown(options: {
    id: string
    title: string
    text: string
    endsAt: number
    deepLink?: string
    channelId?: string
    channelName?: string
  }): boolean
  cancelCountdown(id: string): void
  startUpload(options: {
    id: string
    url: string
    method?: string
    headers?: Record<string, string>
    fields?: Record<string, string>
    files: { field?: string; uri: string; name: string; mimeType: string }[]
    title: string
    channelName?: string
  }): Promise<string>
  getUpload(id: string): Promise<UploadState | null>
  cancelUpload(id: string): void
  /** Redraws the home-screen widget of that name at a time (epoch ms). Not in an app before 0.3.0. */
  redrawWidgetAt?(name: string, at: number): void
  addListener(event: 'onShare', listener: () => void): Subscription
  addListener(event: 'onTransfer', listener: (state: UploadState) => void): Subscription
}

const native = requireOptionalNativeModule<Native>('CampusPulseDevice')

/** The module, or null in a binary that predates it (Expo Go, an old APK). */
export const device: Native | null = native
export const deviceAvailable = native != null
