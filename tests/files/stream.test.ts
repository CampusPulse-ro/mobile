/** Links that work for ten minutes: a recording gets a new one as often as it needs, while it plays. */
import { expect, test } from 'bun:test'

import { goOn, movedTo, newStream, type Stream } from '../../src/files/viewers/stream'

const play = (stream: Stream, seconds: number) => {
  stream.playing = true
  for (let i = 0; i < seconds; i++) movedTo(stream, stream.time + 1)
}
const link = () => Promise.resolve('new link')
const loads = () => Promise.resolve()

test('a new link after every pause, as long as it plays in between', async () => {
  const stream = newStream()
  for (let pause = 0; pause < 8; pause++) {
    play(stream, 60)
    expect(await goOn(stream, link, loads)).toBe(true)
  }
  expect(stream.time).toBe(480)
})

test('three links in a row that get nothing playing end it', async () => {
  const stream = newStream()
  play(stream, 60)
  const went: boolean[] = []
  for (let i = 0; i < 4; i++) went.push(await goOn(stream, link, loads))
  expect(went).toEqual([true, true, true, false])
})

test('it goes on from the same second, playing if it was, whatever the player says meanwhile', async () => {
  const stream = newStream()
  play(stream, 75)
  const got: [string, number, boolean][] = []
  await goOn(stream, link, async (uri, from, playing) => {
    movedTo(stream, 0) // the new link starts at 0
    got.push([uri, from, playing])
  })
  await goOn(stream, link, async (uri, from, playing) => void got.push([uri, from, playing]))
  expect(got).toEqual([
    ['new link', 75, true],
    ['new link', 75, true],
  ])
})

test('the same error twice asks for one link', async () => {
  const stream = newStream()
  let links = 0
  const renew = async () => `link ${++links}`
  expect(await Promise.all([goOn(stream, renew, loads), goOn(stream, renew, loads)])).toEqual([
    true,
    true,
  ])
  expect(links).toBe(1)
})

test("a jump isn't playing", async () => {
  const stream = newStream()
  play(stream, 60)
  for (let i = 0; i < 3; i++) {
    await goOn(stream, link, loads)
    movedTo(stream, 600)
    movedTo(stream, 60)
    play(stream, 2)
  }
  expect(await goOn(stream, link, loads)).toBe(false)
})

test('no link (a copy on the phone, or none to be had) ends it', async () => {
  expect(await goOn(newStream(), null, loads)).toBe(false)
  expect(await goOn(newStream(), () => Promise.reject(new Error('offline')), loads)).toBe(false)
})
