/** The phone, as far as a hand-in needs it: files in memory, and the native upload. */
import { QueryClient } from '@tanstack/react-query'
import { mock } from 'bun:test'

import { CHANGED, server } from './server'

/** Every file on the phone, by its uri. */
export const disk = new Map<string, string>()

const join = (parts: (string | { uri: string })[]) =>
  parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/')

class Directory {
  uri: string
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = join(parts)
  }
  get name() {
    return this.uri.split('/').pop() ?? ''
  }
  get exists() {
    return [...disk.keys()].some((uri) => uri.startsWith(`${this.uri}/`))
  }
  create() {}
  delete() {
    for (const uri of disk.keys()) if (uri.startsWith(`${this.uri}/`)) disk.delete(uri)
  }
  list() {
    const names = [...disk.keys()]
      .filter((uri) => uri.startsWith(`${this.uri}/`))
      .map((uri) => uri.slice(this.uri.length + 1).split('/')[0])
    return [...new Set(names)].map((name) => new Directory(this, name))
  }
}

class File extends Directory {
  get exists() {
    return disk.has(this.uri)
  }
  get size() {
    return disk.get(this.uri)?.length ?? 0
  }
  get parentDirectory() {
    return new Directory(this.uri.slice(0, this.uri.lastIndexOf('/')))
  }
  write(text: string) {
    disk.set(this.uri, text)
  }
  textSync() {
    return disk.get(this.uri) ?? ''
  }
  async bytes() {
    return new TextEncoder().encode(this.textSync())
  }
  copySync(target: File) {
    if (!this.exists) throw new Error('no such file')
    target.write(this.textSync())
  }
  delete() {
    disk.delete(this.uri)
  }
}

type Upload = { id: string; fields: Record<string, string>; files: { name: string }[] }
let heard: (state: object) => void = () => undefined

/** The app's own module: it answers with what the server said, as an event. */
const device = {
  addListener: (_: string, listener: (state: object) => void) => {
    heard = listener
    return { remove: () => undefined }
  },
  getUpload: async () => null,
  cancelUpload: () => undefined,
  startUpload: async ({ id, fields, files }: Upload) => {
    const names = files.map((f) => f.name)
    const status = server.receive('device', fields, names)
    const body = status === 409 ? JSON.stringify(CHANGED) : ''
    heard({ id, state: 'succeeded', sent: 1, total: 1, status, body })
  },
}

mock.module('expo-file-system', () => ({ File, Directory, Paths: { document: 'doc' } }))
mock.module('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: async () => new ArrayBuffer(2),
}))
mock.module('@/files/store', () => ({ safeName: (name: string) => name }))
mock.module('@/design/haptics', () => ({ haptic: () => undefined }))
mock.module('@/auth/session', () => ({
  getAccessToken: async () => 'token',
  accessTokenAfterUnauthorized: async () => 'token',
}))
mock.module('@/device', () => ({ device }))
mock.module('@/api/queryClient', () => ({
  queryClient: new QueryClient(),
  showStored: async () => undefined,
}))
mock.module('@/api/client', async () => ({
  ...(await import('@/api/http')),
  api: server.api,
}))
