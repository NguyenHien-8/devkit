import { expect, test } from 'bun:test'
import { itemAt, requireValue } from '../../src/shared/require-value.ts'

test('required values distinguish nullish lookups from falsy values', () => {
  for (const value of [0, false, '']) expect(requireValue(value)).toBe(value)
  expect(() => requireValue(null)).toThrow(TypeError)
  expect(() => requireValue(undefined)).toThrow(TypeError)
})

test('indexed reads preserve null entries and zeroes and reject missing slots', () => {
  expect(itemAt([null], 0)).toBeNull()
  const buffer = new Uint16Array(1)
  expect(itemAt(buffer, 0)).toBe(0)
  expect(() => itemAt(buffer, buffer.length)).toThrow(RangeError)
  expect(() => itemAt(new Array<number>(1), 0)).toThrow(RangeError)
})
