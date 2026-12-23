/**
 * A save of a submission as it goes out (`PUT …/submission`). Both ways to send it, the device
 * module's upload and `fetch`, and the confirmation before it read the same fields: what the
 * student confirms is what goes.
 */
import type { StagedFile } from './staging'

/** What a save changes. Without `keep` and `files` the submitted files stay as they are. */
export interface Change {
  text?: string
  acceptStatement?: boolean
  /**
   * When Campus Virtual's copy was last changed, as the student confirmed on it (null: never). If
   * it changed since, nothing is saved: an upload may have waited hours for a connection.
   */
  modifiedAt: string | null
  /** The submitted files that stay (their `fileId`), when any file changes. */
  keep?: string[]
  /** The new files, when any file changes. */
  files?: StagedFile[]
}

export type Fields = { [name: string]: string }

/**
 * The form's fields, before the file parts. `keep` and `files` only when the student changed the
 * files: an empty list there means "none", and Campus Virtual removes every file.
 */
export function fieldsOf(change: Change): Fields {
  const fields: Fields = {}
  if (change.text !== undefined) fields.text = change.text
  if (change.acceptStatement) fields.acceptStatement = 'true'
  fields.modifiedAt = change.modifiedAt ?? ''
  if (change.keep !== undefined || change.files !== undefined) {
    fields.keep = JSON.stringify(change.keep ?? [])
    // The file parts follow in this order.
    fields.files = JSON.stringify(
      (change.files ?? []).map((f) => ({ name: f.name, bytes: f.size ?? 0 })),
    )
  }
  return fields
}

/** The submitted files a save with these fields removes, whatever the reason. */
export function goesAway<F extends { fileId?: string | null }>(
  fields: Fields,
  submitted: F[],
): F[] {
  if (fields.keep === undefined && fields.files === undefined) return []
  const keep = JSON.parse(fields.keep ?? '[]') as string[]
  return submitted.filter((file) => !file.fileId || !keep.includes(file.fileId))
}
