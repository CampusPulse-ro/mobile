import { File } from 'expo-file-system'

import { api, ApiError, unwrap } from '@/api/client'
import type { components } from '@/api/schema'
import { decodeText } from '@/files/text'

import { baseName } from './convert'
import type { ConvertFailure } from './staging'

type ConversionStatus = components['schemas']['DocumentConversionStatus']

/** Why the converter didn't make the PDF, in the stage's words. */
export function serverFailure(error: unknown): ConvertFailure {
  if (!(error instanceof ApiError)) return 'converter'
  const reason = (error.body as { reason?: string } | null)?.reason ?? null
  if (reason === 'passwordProtected') return 'passwordProtected'
  if (reason === 'tooBig') return 'tooBig'
  if (error.type === 'conversion-limit') return 'limit'
  if (error.type === 'conversion-failed') return 'serverFailed'
  return 'converter'
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * The student's own office file to PDF through CampusPulse's converter (api #98: `POST
 * /me/campus-virtual/conversions`, then `GET …/{id}` at the API's pace until the PDF comes): for
 * this student alone, kept 24 hours on the server. The PDF goes into `target`.
 */
export async function convertOnServer(
  file: { uri: string; name: string; mimeType: string },
  target: File,
): Promise<{ name: string; mimeType: string }> {
  const form = new FormData()
  form.append('target', 'pdf')
  // The app's fetch (expo/fetch) sends a part from anything with `bytes()` (see saveSubmission).
  const part = { name: file.name, type: file.mimeType, bytes: () => new File(file.uri).bytes() }
  form.append('file', part as never)
  const started = unwrap(
    await api.POST('/me/campus-virtual/conversions', {
      body: form as never,
      bodySerializer: (body: unknown) => body as FormData,
    }),
  ) as ConversionStatus
  const id = started.id
  if (!id) throw new ApiError(502, null)
  for (let wait = 1000; ; wait = Math.min(wait * 1.5, 5000)) {
    const result = await api.GET('/me/campus-virtual/conversions/{id}', {
      params: { path: { id } },
      parseAs: 'arrayBuffer',
    })
    const bytes = new Uint8Array(unwrap(result) as unknown as ArrayBuffer)
    if (result.response.status === 200) {
      target.write(bytes)
      return { name: started.name ?? `${baseName(file.name)}.pdf`, mimeType: 'application/pdf' }
    }
    // 202: still queued or converting; a status that ends it is an end.
    const status = JSON.parse(decodeText(bytes, 'utf-8').text) as ConversionStatus
    if (
      status.state === 'failed' ||
      status.state === 'unsupported' ||
      status.state === 'unavailable'
    )
      throw new ApiError(422, { type: 'conversion-failed', reason: null }, null)
    const retry = Number(result.response.headers.get('Retry-After'))
    await sleep(Number.isFinite(retry) && retry > 0 ? Math.min(retry, 10) * 1000 : wait)
  }
}
