/** What a hand-in sends, and what is on Campus Virtual after it. */
import './phone'

import { beforeEach, describe, expect, test } from 'bun:test'

import { fieldsOf, goesAway, type Change } from '../../src/activity/assign/request'
import { cleanName, countWords, setProblems } from '../../src/activity/checks'
import { pass, resetTime } from '../clock'
import { disk } from './phone'
import { server } from './server'

const { dismissHandIn, handIn, handInOf, noticeArrival, onHandInEnd } =
  await import('../../src/activity/assign/handIns')
const { addFiles, clearStage, keepText, putTextAside, setText, stagedFiles, takeTextBack } =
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

const both = ['report.pdf', 'data.csv']
/** The stage as it is on the phone (`stage.json`). */
const kept = () => JSON.parse(disk.get(`doc/staging/${KEY}/stage.json`) ?? '{}')
const waiting = () => ({
  text: kept().text ?? null,
  files: (kept().files ?? []).map((f: { name: string }) => f.name),
})

/** How each hand-in ended, and whether it left something behind. */
const ends: string[] = []
onHandInEnd((job) =>
  ends.push(`${job.failure?.kind ?? job.step}${job.leftover ? ', the rest stays' : ''}`),
)

/** Hands the change in, as confirmed on `modifiedAt`, and says how it ended. */
async function save(
  what: Partial<Change>,
  after: string[],
  modifiedAt = server.now().submission.modifiedAt,
) {
  const change: Change = { modifiedAt, ...what }
  if (change.text !== undefined) setText(KEY, change.text)
  ends.length = 0
  const bytesOf = (name: string) =>
    (change.files ?? []).find((file) => file.name === name)?.size ??
    server.now().submission.files.find((file) => file.name === name)?.bytes ??
    null
  void handIn(
    KEY,
    {
      courseId: 2,
      assignmentId: 26,
      cmid: 27,
      name: 'Essay',
      drafts: true,
      files: after.map((name) => ({ name: cleanName(name), bytes: bytesOf(name) })),
      before: modifiedAt,
    },
    change,
  )
  for (let second = 0; second < 60 && ends.length === 0; second++) await pass(1000)
  return ends.join(', ')
}

/** The version that `reset` leaves there. */
const modifiedAt = '2026-12-23T10:00:00.000Z'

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
    expect(server.sent).toEqual([{ by: 'fetch', fields: { text: 'New', modifiedAt }, parts: 0 }])
    expect(there()).toEqual(['report.pdf', 'data.csv'])
  })

  test('the text cleared: only the text', async () => {
    expect(await save({ text: '' }, ['report.pdf', 'data.csv'])).toBe('done')
    expect(server.sent[0].fields).toEqual({ text: '', modifiedAt })
    expect(there()).toEqual(['report.pdf', 'data.csv'])
  })

  test('files only: nothing about the text', async () => {
    const files = staged('more.txt')
    const keep = [idOf('report.pdf'), idOf('data.csv')]
    const names = ['report.pdf', 'data.csv', 'more.txt']
    expect(await save({ keep, files }, names)).toBe('done')
    expect(server.sent[0].by).toBe('device')
    expect(Object.keys(server.sent[0].fields)).toEqual(['modifiedAt', 'keep', 'files'])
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
  const names = (change: Partial<Change>) =>
    goesAway(fieldsOf({ modifiedAt, ...change }), server.now().submission.files).map(
      (file) => file.name,
    )

  test('the confirmation reads what the request removes', () => {
    expect(names({ text: 'New' })).toEqual([])
    expect(names({ keep: [idOf('data.csv')], files: [] })).toEqual(['report.pdf'])
    // The mistake this is for: an empty list that nobody meant.
    expect(names({ text: 'New', files: [] })).toEqual(['report.pdf', 'data.csv'])
  })

  test('a file without an id can only be replaced, and is named', () => {
    const fields = fieldsOf({ modifiedAt, keep: ['a'], files: [] })
    expect(goesAway(fields, [{ fileId: null }, { fileId: 'a' }])).toEqual([{ fileId: null }])
  })

  test('a file missing afterwards is said, also when none was changed', async () => {
    expect(await save({ text: 'New', files: [] }, ['report.pdf', 'data.csv'])).toBe('filesDiffer')
  })
})

describe('newer work on Campus Virtual', () => {
  test('an upload that waited while something newer was saved changes nothing', async () => {
    const files = staged('old.txt')
    server.save({ text: 'The final version, from a computer' })
    expect(await save({ text: 'Mine', keep: [], files }, ['old.txt'], modifiedAt)).toBe('refused')
    expect(server.sent[0].fields.modifiedAt).toBe(modifiedAt)
    expect(server.now().submission.text).toBe('The final version, from a computer')
    expect(there()).toEqual(['report.pdf', 'data.csv'])
    expect(waiting()).toEqual({ text: 'Mine', files: ['old.txt'] })
  })

  test('sent again after its answer was lost: refused as changed, and it is the receipt', async () => {
    server.loseTheAnswer()
    await save({ text: 'Sent' }, both)
    server.arrive()
    expect(await save({ text: 'Sent' }, both, modifiedAt)).toBe('done')
    expect(server.sent.length).toBe(2)
  })

  test('the old file of that name is not taken for the new one', async () => {
    const files = staged('report.pdf')
    server.loseTheAnswer()
    const keep = [idOf('data.csv')]
    expect(await save({ keep, files }, ['data.csv', 'report.pdf'])).toBe('dropped')
    noticeArrival(KEY, server.now() as never)
    expect(ends).toEqual(['dropped'])
    expect(waiting().files).toEqual(['report.pdf'])
  })

  /** What stops a hand-in of the stage's text, with what is on Campus Virtual now. */
  const stops = () =>
    setProblems({
      rules: { onlineText: { wordLimit: null }, files: null } as never,
      submission: server.now().submission as never,
      added: [],
      files: [],
      filesChanged: false,
      text: kept().text ?? null,
      textBase: kept().textBase ?? null,
      statementAccepted: false,
      needsStatement: false,
    }).map((problem) => problem.kind)

  test('another text there than the one it was started from: the student chooses', () => {
    setText(KEY, 'M', 'Old')
    setText(KEY, 'Mine', 'Old')
    expect(stops()).toEqual([])
    server.save({ text: 'From a computer' })
    expect(stops()).toEqual(['textElsewhere'])
    keepText(KEY, 'From a computer')
    expect(stops()).toEqual([])
  })

  test('the other one, and then their own again', () => {
    setText(KEY, 'Mine', 'Old')
    server.save({ text: 'From a computer' })
    putTextAside(KEY)
    expect([kept().text, kept().textAside]).toEqual([null, 'Mine'])
    setText(KEY, 'From a computer, and more', 'From a computer')
    takeTextBack(KEY, 'From a computer')
    expect([kept().text, kept().textAside]).toEqual(['Mine', 'From a computer, and more'])
    expect(stops()).toEqual([])
  })

  test('what was written after a hand-in goes on from what arrived', async () => {
    server.loseTheAnswer()
    await save({ text: 'Sent' }, both)
    setText(KEY, 'Sent, and more', 'Old')
    server.arrive()
    await pass(12_000)
    expect(kept().textBase).toBe('Sent')
    expect(stops()).toEqual([])
  })
})

describe('as Moodle has it', () => {
  test('a name that Moodle changes is still the file that was sent', async () => {
    const files = staged('Lab 3 & 4: "final".pdf')
    expect(await save({ keep: [], files }, ['Lab 3 & 4: "final".pdf'])).toBe('done')
    expect(there()).toEqual(['Lab 3  4 final.pdf'])
  })

  test('words', () => {
    expect(countWords("It's a-b_c, 1.5 – see https://upt.ro/a-b — ok.")).toBe(6)
    expect(countWords('• one\n• two')).toBe(4)
    expect(countWords('  \n ')).toBe(0)
  })
})

describe('the answer is lost', () => {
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
    // …and the app says that something else is there.
    expect(handInOf(KEY)?.failure?.kind).toBe('differs')
    expect(waiting().text).toBe('Mine')
  })

  test('nor is one that differs only in a sign', async () => {
    server.loseTheAnswer()
    await save({ text: 'if (a == b)' }, both)
    server.save({ text: 'if (a = b)' })
    await pass(60_000)
    expect(handInOf(KEY)?.failure?.kind).toBe('differs')
    expect(waiting().text).toBe('if (a == b)')
  })

  test("saved, but the answer couldn't show it: read again, it is there", async () => {
    server.saveUnshown()
    expect(await save({ text: 'Sent' }, both)).toBe('done')
    expect(server.sent.length).toBe(1)
  })

  test("saved, and Campus Virtual can't be read: it says so, and never sends it again", async () => {
    server.saveUnshown()
    server.readable(false)
    expect(await save({ text: 'Sent' }, both)).toBe('written')
    // The page read again later is its receipt.
    server.readable(true)
    expect(noticeArrival(KEY, server.now() as never)).toBe(true)
    expect(handInOf(KEY)?.step).toBe('done')
    expect(server.sent.length).toBe(1)
    expect(waiting().text).toBe(null)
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
