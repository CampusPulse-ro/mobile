/**
 * One assignment's submission behind our API, with the API's rule for a save: a form with `keep`
 * or `files` replaces the files (the kept ones and the new ones); a form with neither leaves them.
 * A save that names another version than the one there changes nothing. It can lose an answer, save
 * late, and stop answering reads.
 */
type Submitted = { name: string; fileId: string; bytes: number }

interface Sent {
  by: 'fetch' | 'device'
  fields: Record<string, string>
  parts: number
}

let files: Submitted[] = []
let text = ''
let minute = 0
let nextId = 1
const sent: Sent[] = []
/** Saves that a gateway gave up on, and that get there later. */
let onTheWay: (() => void)[] = []
let losing = false
let unshown = false
let readable = true

const detail = () => ({
  assignment: { id: 26, courseId: 2, cmid: 27, drafts: true },
  submission: {
    status: 'draft',
    text,
    files: files.map((file) => ({ ...file })),
    modifiedAt: new Date(Date.UTC(2026, 11, 23, 10, minute)).toISOString(),
  },
  actions: { edit: true },
})

const answer = () => ({ data: detail(), response: new Response(null, { status: 200 }) })
/** How Moodle keeps a name. */
const kept = (name: string) => name.replace(/[&<>"`|':\\/]/g, '')
/** The API's 409. */
export const CHANGED = { type: 'campus-virtual-submission-changed', status: 409 }
/** Its 502 for a save that was made, but couldn't be read again. */
export const WRITTEN = { type: 'campus-virtual-written', status: 502 }

export const server = {
  reset(there: { text?: string; files?: string[] }) {
    text = there.text ?? ''
    files = (there.files ?? []).map((name) => ({ name, fileId: `f${nextId++}`, bytes: 1 }))
    minute = 0
    sent.length = 0
    onTheWay = []
    losing = unshown = false
    readable = true
  },
  /** The next save is made, but the page can't be read again for its answer. */
  saveUnshown() {
    unshown = true
  },
  /** The next save gets no answer; it is there after `arrive()`, or never. */
  loseTheAnswer() {
    losing = true
  },
  arrive() {
    for (const save of onTheWay.splice(0)) save()
  },
  readable(can: boolean) {
    readable = can
  },
  sent,
  now: detail,
  /** The status the app gets: 504 for no answer, 502 for saved without the page after it. */
  receive(by: Sent['by'], fields: Record<string, string>, parts: string[]): number {
    sent.push({ by, fields, parts: parts.length })
    const save = () => {
      if (fields.modifiedAt !== detail().submission.modifiedAt) return 409
      server.save(fields)
      return 200
    }
    if (unshown) {
      unshown = false
      return save() === 200 ? 502 : 409
    }
    if (!losing) return save()
    onTheWay.push(save)
    losing = false
    return 504
  },
  save(fields: Record<string, string>) {
    if (fields.text !== undefined) text = fields.text
    if (fields.keep !== undefined || fields.files !== undefined) {
      const keep = JSON.parse(fields.keep ?? '[]') as string[]
      const added = JSON.parse(fields.files ?? '[]') as { name: string; bytes: number }[]
      files = [
        ...files.filter((file) => keep.includes(file.fileId)),
        ...added.map((file) => ({ ...file, name: kept(file.name), fileId: `f${nextId++}` })),
      ]
    }
    minute++
  },
  api: {
    GET: async () => {
      if (!readable) throw new TypeError('Network request failed')
      return answer()
    },
    PUT: async (_: string, { body }: { body: FormData }) => {
      const fields: Record<string, string> = {}
      const parts: string[] = []
      for (const [name, value] of body.entries())
        if (name === 'file') parts.push(name)
        else fields[name] = value as string
      const status = server.receive('fetch', fields, parts)
      if (status === 504) throw new TypeError('Network request failed')
      return status === 200
        ? answer()
        : {
            error: status === 502 ? WRITTEN : CHANGED,
            response: new Response(null, { status }),
          }
    },
  },
}
