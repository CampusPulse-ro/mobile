/** What may become a path on the phone. */
import { expect, test } from 'bun:test'

import { isFileId, isInside, isKeptId } from '../../src/files/ids'

const ID = '4983fd6b-563e-ecab-9fd9-8d96d7c5e650'

test('only an id, and its PDF', () => {
  expect([isFileId(ID), isFileId(ID.toUpperCase()), isKeptId(ID), isKeptId(`${ID}:pdf`)]).toEqual([
    true,
    true,
    true,
    true,
  ])
  expect(isFileId(`${ID}:pdf`)).toBe(false)
  for (const id of [
    '',
    '.',
    '..',
    '../../files',
    '..%2F..%2Ffiles',
    `${ID}/..`,
    `../${ID}`,
    `${ID}\n`,
    `${ID}::a.txt`,
    'local:a.txt',
    'staged',
    ':pdf',
  ])
    expect([id, isFileId(id), isKeptId(id)]).toEqual([id, false, false])
})

test('only inside the folders, with no way back up', () => {
  const folders = ['file:///data/app/cache/files/', 'file:///data/app/files/staging']
  const inside = (uri: string) => isInside(uri, folders)
  expect(inside(`file:///data/app/cache/files/${ID}/a.pdf`)).toBe(true)
  expect(inside('file:///data/app/files/staging/3-7/1-raport%20final..pdf')).toBe(true)
  for (const uri of [
    'file:///data/app/cache/files',
    'file:///data/app/files/staging-other/a',
    'file:///data/app/files/SQLite/files.db',
    'file:///data/app/cache/files/../../files/a',
    'file:///data/app/cache/files/%2e%2e/%2E%2E/files/a',
    'file:///data/app/cache/files/..%2F..%2Ffiles/a',
    'file:///data/app/cache/files/%',
    'https://example.org/a.pdf',
    '',
  ])
    expect([uri, inside(uri)]).toEqual([uri, false])
})
