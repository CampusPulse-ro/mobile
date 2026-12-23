/**
 * One assignment's submission behind our API, with the API's rule for a save: a form with `keep`
 * or `files` replaces the files (the kept ones and the new ones); a form with neither leaves them.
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
  },
  sent,
  now: detail,
  save(by: Sent['by'], fields: Record<string, string>, parts: string[]) {
    sent.push({ by, fields, parts: parts.length })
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
    GET: async () => answer(),
    PUT: async (_: string, { body }: { body: FormData }) => {
      const fields: Record<string, string> = {}
      const parts: string[] = []
      for (const [name, value] of body.entries())
        if (name === 'file') parts.push(name)
        else fields[name] = value as string
      server.save('fetch', fields, parts)
      return answer()
    },
  },
}
