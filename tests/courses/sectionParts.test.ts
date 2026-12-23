/** Moving sections as the course page does, against a server that keeps exactly what it gets. */
import { MutationObserver, QueryClient, QueryObserver } from '@tanstack/react-query'
import { beforeEach, expect, mock, test } from 'bun:test'

import * as http from '../../src/api/http'
import type { Contents, Part } from '../../src/courses/api'
import type { Restore, Retag } from '../../src/courses/retag'
import { pass, resetTime } from '../clock'

const NAMES: Record<string, Part> = { 19: 'course', 20: 'lab', 21: 'lab' }
let kept: Record<string, Part> = {}
const sent: Record<string, Part>[] = []
const slow = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const contents = () => {
  // A course with no lecture section isn't grouped: no section says its part then.
  const grouped = Object.keys(NAMES).some((id) => (kept[id] ?? NAMES[id]) === 'course')
  return {
    courseId: 4,
    mode: grouped ? 'parts' : 'plain',
    sections: Object.keys(NAMES).map((id) => ({
      id: Number(id),
      part: grouped ? (kept[id] ?? NAMES[id]) : null,
      partSource: kept[id] ? 'student' : 'section',
      retagged: id in kept,
      items: [],
    })),
  } as unknown as Contents
}
const ok = (data: unknown) => ({ data, response: new Response(null, { status: 200 }) })

mock.module('@/campusVirtual/api', () => ({ useCampusVirtualStatus: () => ({}) }))
mock.module('@/api/client', () => ({
  ...http,
  api: {
    GET: async () => {
      const now = contents()
      await slow(1500)
      return ok(now)
    },
    PUT: async (_: string, { body }: { body: { parts: Record<string, Part> } }) => {
      sent.push(body.parts)
      await slow(200)
      kept = { ...body.parts }
      return ok(body)
    },
  },
}))
const { contentsKey, sectionPartMutation } = await import('../../src/courses/api')

let client: QueryClient
let page: QueryObserver<Contents>
beforeEach(() => {
  resetTime()
  kept = {}
  sent.length = 0
  client = new QueryClient()
  client.setQueryData(contentsKey(4), contents())
  page = new QueryObserver<Contents>(client, {
    queryKey: contentsKey(4),
    queryFn: async () => {
      const now = contents()
      await slow(1500)
      return now
    },
    staleTime: Infinity,
  })
  page.subscribe(() => undefined)
})
const change = (what: Retag | Restore) =>
  void new MutationObserver(client, sectionPartMutation(client, 4))
    .mutate(what)
    .catch(() => undefined)
const move = (sectionId: number, part: Part | null) => change({ sectionId, part })

test('three moves, then the last undone', async () => {
  move(21, 'exam')
  await pass(5000)
  move(20, 'seminar')
  await pass(5000)
  const before = client.getQueryData<Contents>(contentsKey(4))!
  // The only lecture section: the course isn't grouped any more.
  move(19, 'project')
  await pass(5000)
  change({ before })
  await pass(5000)
  expect(sent.at(-1)).toEqual({ 20: 'seminar', 21: 'exam' })
  expect(kept).toEqual({ 20: 'seminar', 21: 'exam' })
})

test('two moves at once', async () => {
  move(21, 'exam')
  move(20, 'seminar')
  await pass(10_000)
  expect(kept).toEqual({ 20: 'seminar', 21: 'exam' })
})
