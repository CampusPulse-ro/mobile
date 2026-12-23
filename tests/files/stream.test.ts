/** Links that work for ten minutes: a recording gets a new one as often as it needs, while it plays. */
import { expect, test } from 'bun:test'

import { mayRenew, movedTo, newStream, type Stream } from '../../src/files/viewers/stream'

const play = (stream: Stream, seconds: number) => {
  for (let i = 0; i < seconds; i++) movedTo(stream, stream.time + 1)
}

test('a new link after every pause, as long as it plays in between', () => {
  const stream = newStream()
  for (let pause = 0; pause < 8; pause++) {
    play(stream, 60)
    expect(mayRenew(stream)).toBe(true)
  }
  expect(stream.time).toBe(480)
})

test('three links in a row that get nothing playing end it', () => {
  const stream = newStream()
  play(stream, 60)
  expect([mayRenew(stream), mayRenew(stream), mayRenew(stream), mayRenew(stream)]).toEqual([
    true,
    true,
    true,
    false,
  ])
})

test("a jump isn't playing: not the student's, nor the 0 while a new link loads", () => {
  const stream = newStream()
  play(stream, 60)
  for (let i = 0; i < 3; i++) {
    mayRenew(stream)
    movedTo(stream, 0)
    movedTo(stream, 60)
    play(stream, 2)
  }
  expect(mayRenew(stream)).toBe(false)
})
