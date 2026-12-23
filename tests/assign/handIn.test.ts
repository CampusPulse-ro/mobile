/** What a hand-in sends, and what is on Campus Virtual after it. */
import './phone'

import { beforeEach, describe, expect, test } from 'bun:test'

import { fieldsOf, goesAway, type Change } from '../../src/activity/assign/request'
import { pass, resetTime } from '../clock'
import { disk } from './phone'
import { server } from './server'

const { dismissHandIn, handIn, noticeArrival, onHandInEnd } =
  await import('../../src/activity/assign/handIns')
const { addFiles, clearStage, setText, stagedFiles } =
  await import('../../src/activity/assign/staging')

const KEY = '2-26'
const there = () => server.now().submission.files.map((file) => file.name)
const idOf = (name: string) =>
  server.now().submission.files.find((file) => file.name === name)?.fileId ?? ''

/** A file from the phone, in the stage. */
function staged(...names: string[]) {
  for (const name of names) disk.set(`picked/${name}`, name)
  const rows = addFiles(
    KEY,
    names.map((name) => ({ uri: `picked/${name}`, name, mimeType: 'text/plain' })),
  )
  return stagedFiles(
    KEY,
    rows.map((row) => row.id),
  )!
}

/** How each hand-in ended, and whether it left something behind. */
const ends: string[] = []
onHandInEnd((job) =>
  ends.push(`${job.failure?.kind ?? job.step}${job.leftover ? ', the rest stays' : ''}`),
)

/** Hands the change in, as confirmed, and says how it ended. */
async function save(change: Change, after: string[]) {
  if (change.text !== undefined) setText(KEY, change.text)
  ends.length = 0
  const before = server.now().submission.modifiedAt
  void handIn(
    KEY,
    {
      courseId: 2,
      assignmentId: 26,
      cmid: 27,
      name: 'Essay',
      drafts: true,
      names: after,
      before,
    },
    change,
  )
  for (let second = 0; second < 60 && ends.length === 0; second++) await pass(1000)
  return ends.join(', ')
}

beforeEach(() => {
  resetTime()
  dismissHandIn(KEY)
  clearStage(KEY)
  disk.clear()
  server.reset({ text: 'Old', files: ['report.pdf', 'data.csv'] })
})

describe('what goes out', () => {
  test('text only: nothing about files, and they stay', async () => {
    expect(await save({ text: 'New' }, ['report.pdf', 'data.csv'])).toBe('done')
    expect(server.sent).toEqual([{ by: 'fetch', fields: { text: 'New' }, parts: 0 }])
    expect(there()).toEqual(['report.pdf', 'data.csv'])
  })

  test('the text cleared: only the text', async () => {
    expect(await save({ text: '' }, ['report.pdf', 'data.csv'])).toBe('done')
    expect(server.sent[0].fields).toEqual({ text: '' })
    expect(there()).toEqual(['report.pdf', 'data.csv'])
  })

  test('files only: nothing about the text', async () => {
    const files = staged('more.txt')
    const keep = [idOf('report.pdf'), idOf('data.csv')]
    const names = ['report.pdf', 'data.csv', 'more.txt']
    expect(await save({ keep, files }, names)).toBe('done')
    expect(server.sent[0].by).toBe('device')
    expect(Object.keys(server.sent[0].fields)).toEqual(['keep', 'files'])
    expect(server.now().submission.text).toBe('Old')
    expect(there()).toEqual(names)
  })

  test('both, by the upload and, with a long text, by fetch', async () => {
    for (const text of ['New', 'Long '.repeat(3000)]) {
      server.reset({ files: ['report.pdf'] })
      const files = staged('more.txt')
      const names = ['report.pdf', 'more.txt']
      expect(await save({ text, keep: [idOf('report.pdf')], files }, names)).toBe('done')
      expect(server.sent[0].by).toBe(text === 'New' ? 'device' : 'fetch')
      expect(server.sent[0].fields.text).toBe(text)
      expect(server.sent[0].parts).toBe(1)
      expect(there()).toEqual(names)
    }
  })

  test('files taken out on purpose: one, and all', async () => {
    expect(await save({ keep: [idOf('data.csv')], files: [] }, ['data.csv'])).toBe('done')
    expect(there()).toEqual(['data.csv'])
    expect(await save({ keep: [], files: [] }, [])).toBe('done')
    expect(there()).toEqual([])
    expect(server.now().submission.text).toBe('Old')
  })
})

describe('no file goes away unseen', () => {
  const names = (change: Change) =>
    goesAway(fieldsOf(change), server.now().submission.files).map((file) => file.name)

  test('the confirmation reads what the request removes', () => {
    expect(names({ text: 'New' })).toEqual([])
    expect(names({ keep: [idOf('data.csv')], files: [] })).toEqual(['report.pdf'])
    // The mistake this is for: an empty list that nobody meant.
    expect(names({ text: 'New', files: [] })).toEqual(['report.pdf', 'data.csv'])
  })

  test('a file without an id can only be replaced, and is named', () => {
    const fields = fieldsOf({ keep: ['a'], files: [] })
    expect(goesAway(fields, [{ fileId: null }, { fileId: 'a' }])).toEqual([{ fileId: null }])
  })

  test('a file missing afterwards is said, also when none was changed', async () => {
    expect(await save({ text: 'New', files: [] }, ['report.pdf', 'data.csv'])).toBe('filesDiffer')
  })
})

describe('the answer is lost', () => {
  const both = ['report.pdf', 'data.csv']
  /** What waits on the phone, as `stage.json` has it. */
  const waiting = () => {
    const list = JSON.parse(disk.get(`doc/staging/${KEY}/stage.json`) ?? '{}')
    return {
      text: list.text ?? null,
      files: (list.files ?? []).map((f: { name: string }) => f.name),
    }
  }

  test('it arrives while the app still looks: only what went leaves the phone', async () => {
    server.loseTheAnswer()
    expect(await save({ text: 'Sent' }, both)).toBe('dropped')
    setText(KEY, 'Sent, and more')
    server.arrive()
    await pass(12_000)
    expect(ends).toEqual(['dropped', 'done, the rest stays'])
    expect(waiting()).toEqual({ text: 'Sent, and more', files: [] })
  })

  test('nothing was added since: nothing stays', async () => {
    server.loseTheAnswer()
    await save({ text: 'Sent' }, both)
    server.arrive()
    await pass(12_000)
    expect(ends).toEqual(['dropped', 'done'])
    expect(waiting()).toEqual({ text: null, files: [] })
  })

  test('files: the one that went goes, the one added since stays', async () => {
    const files = staged('first.txt')
    const keep = [idOf('report.pdf'), idOf('data.csv')]
    server.loseTheAnswer()
    expect(await save({ keep, files }, [...both, 'first.txt'])).toBe('dropped')
    const [second] = staged('second.txt')
    server.arrive()
    await pass(12_000)
    expect(ends).toEqual(['dropped', 'done, the rest stays'])
    expect(waiting().files).toEqual(['second.txt'])
    expect(disk.has(second.uri)).toBe(true)
    expect(disk.has(files[0].uri)).toBe(false)
  })

  test('it arrives long after: any later read of the assignment finds it', async () => {
    server.loseTheAnswer()
    await save({ text: 'Sent' }, both)
    await pass(10 * 60_000)
    server.arrive()
    noticeArrival(KEY, server.now() as never)
    expect(ends).toEqual(['dropped', 'done'])
  })

  test('another save from a browser is not this one: the text stays', async () => {
    server.loseTheAnswer()
    await save({ text: 'Mine' }, both)
    server.save({ text: 'From the browser' })
    await pass(60_000)
    noticeArrival(KEY, server.now() as never)
    expect(ends).toEqual(['dropped'])
    expect(waiting().text).toBe('Mine')
  })

  test('the app is closed before anyone knows: the next start still knows what went', async () => {
    server.loseTheAnswer()
    server.readable(false)
    expect(await save({ text: 'Sent' }, both)).toBe('unknown')
    setText(KEY, 'Sent, and more')
    server.arrive()
    server.readable(true)
    const next = (await import(
      '../../src/activity/assign/handIns?restarted' as string
    )) as typeof import('../../src/activity/assign/handIns')
    next.onHandInEnd((job) => ends.push(`${job.step}, ${job.leftover}`))
    void next.resumeHandIn(KEY)
    await pass(5000)
    expect(ends.at(-1)).toBe('done, true')
    expect(waiting().text).toBe('Sent, and more')
  })
})
