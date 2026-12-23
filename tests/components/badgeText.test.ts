/** What a subject's shape holds, on names from UPT's timetable. */
import { expect, test } from 'bun:test'

import { badgeText } from '../../src/components/badgeText'

test('a short name stays as it is', () => {
  for (const name of ['MSA', 'SCADA', 'Fizica', 'Engleza', 'SVS:AIF', 'IoTCAEAI'])
    expect(badgeText(name)).toBe(name)
})

test('a whole name gives its initials, without the small words', () => {
  expect(badgeText('Analiza matematica')).toBe('AM')
  expect(badgeText('Algebra si geometrie')).toBe('AG')
  expect(badgeText('Algebra and Geometry')).toBe('AG')
  expect(badgeText('Utilizarea Instrumentelor de IA')).toBe('UII')
  expect(badgeText('EAI-Sisteme autonome')).toBe('ESA')
  expect(badgeText('Pedagogie 2')).toBe('P2')
  expect(badgeText('Conducerea asistată de calculator a proceselor de fabricatie')).toBe('CACP')
})

test('a single long word gives its start', () => {
  expect(badgeText('Robotică')).toBe('Robo')
  expect(badgeText('Comunicare')).toBe('Comu')
})
