/**
 * One assignment's submission behind our API, with the API's rule for a save: a form with `keep`
 * or `files` replaces the files (the kept ones and the new ones); a form with neither leaves them.
 * It can lose an answer, save late, and stop answering reads.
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

export const server = {
  reset(there: { text?: string; files?: string[] }) {
    text = there.text ?? ''
    files = (there.files ?? []).map((name) => ({ name, fileId: `f${nextId++}`, bytes: 1 }))
    minute = 0
    sent.length = 0
    onTheWay = []
    losing = false
    readable = true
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
  /** Whether there was an answer. */
  receive(by: Sent['by'], fields: Record<string, string>, parts: string[]): boolean {
    sent.push({ by, fields, parts: parts.length })
    if (!losing) server.save(fields)
    else onTheWay.push(() => server.save(fields))
    const answered = !losing
    losing = false
    return answered
  },
  save(fields: Record<string, string>) {
    if (fields.text !== undefined) text = fields.text
    if (fields.keep !== undefined || fields.files !== undefined) {
      const keep = JSON.parse(fields.keep ?? '[]') as string[]
      const added = JSON.parse(fields.files ?? '[]') as { name: string; bytes: number }[]
      files = [
        ...files.filter((file) => keep.includes(file.fileId)),
        ...added.map((file) => ({ ...file, fileId: `f${nextId++}` })),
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
      if (!server.receive('fetch', fields, parts)) throw new TypeError('Network request failed')
      return answer()
    },
  },
}
