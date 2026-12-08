/**
 * Pure TypeScript shared with the web app (the timetable model, dates, the shape library) lives in
 * the web repo, the one source; this app keeps a copy in src/shared/ (docs/design-system.md).
 *
 * `bun run shared:sync` downloads each file from web's `main`, rewrites its imports for this app,
 * adds a "copied, do not edit" header, and records the web commit and each copy's SHA-256 in
 * src/shared/SOURCE.json. `--check` (what CI runs, no network) fails when a copy no longer matches
 * its record: shared code is changed on the web first, then synced here.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const REPO = 'CampusPulse-ro/web'
const RECORD = 'src/shared/SOURCE.json'

/** web path → this app's path, and the import rewrites the copy needs. */
const FILES = [
  { web: 'src/design/shapes.ts', mobile: 'src/shared/shapes.ts', rewrite: [] },
  { web: 'src/timetable/dates.ts', mobile: 'src/shared/timetable/dates.ts', rewrite: [] },
  {
    web: 'src/timetable/model.ts',
    mobile: 'src/shared/timetable/model.ts',
    rewrite: [
      ["from '../design/shapes'", "from '../shapes'"],
      ["from './api'", "from '@/timetable/api'"],
    ],
  },
]

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

if (process.argv.includes('--check')) {
  const record = JSON.parse(await readFile(RECORD, 'utf8'))
  let bad = 0
  for (const { mobile } of FILES) {
    const text = await readFile(mobile, 'utf8').catch(() => null)
    if (text === null || sha256(text) !== record.files[mobile]) {
      console.error(
        `${mobile}: differs from web ${record.commit.slice(0, 7)} (run bun run shared:sync)`,
      )
      bad++
    }
  }
  if (bad) process.exit(1)
  console.log(`src/shared matches web ${record.commit.slice(0, 7)}`)
} else {
  const head = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, {
    headers: { Accept: 'application/vnd.github.sha' },
  })
  if (!head.ok) throw new Error(`web main: HTTP ${head.status}`)
  const commit = (await head.text()).trim()
  const files = {}
  for (const { web, mobile, rewrite } of FILES) {
    const url = `https://raw.githubusercontent.com/${REPO}/${commit}/${web}`
    const response = await fetch(url)
    if (!response.ok) throw new Error(`GET ${url}: HTTP ${response.status}`)
    let text = await response.text()
    for (const [from, to] of rewrite) {
      if (!text.includes(from)) throw new Error(`${web}: expected ${from} to rewrite`)
      text = text.replaceAll(from, to)
    }
    text = `// Copied from the web repo's ${web} at ${commit.slice(0, 7)} by \`bun run shared:sync\`. Do not edit here:\n// change it on the web, then sync (docs/design-system.md).\n${text}`
    await mkdir(dirname(mobile), { recursive: true })
    await writeFile(mobile, text)
    files[mobile] = sha256(text)
    console.log(`${mobile} <- ${web}`)
  }
  await writeFile(RECORD, `${JSON.stringify({ repo: REPO, commit, files }, null, 2)}\n`)
}
