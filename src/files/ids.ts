/**
 * A file's id on Campus Virtual, or its PDF's on this phone (`<id>:pdf`). Ids name folders here, and
 * they can come from an address: nothing else may become part of a path.
 */
const FILE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export const isFileId = (id: string): boolean => FILE_ID.test(id)
export const isKeptId = (id: string): boolean => isFileId(id.replace(/:pdf$/, ''))

/** Whether `uri` is a file inside one of these folders, itself or deeper: no way back up. */
export function isInside(uri: string, folders: string[]): boolean {
  let path: string
  try {
    path = decodeURIComponent(uri)
  } catch {
    return false
  }
  if (/(^|[/\\])\.\.?([/\\]|$)/.test(path) || path.includes('\0')) return false
  return folders.some((folder) => uri.startsWith(folder.replace(/\/*$/, '/')))
}
