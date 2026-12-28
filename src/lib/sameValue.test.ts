import { describe, it, expect } from 'vitest'
import { sameValue } from './sameValue'

describe('sameValue', () => {
  it.each([
    [1, 1],
    ['a', 'a'],
    [true, true],
    [null, null],
    [undefined, undefined],
    [NaN, NaN],
    [[], []],
    [{}, {}],
    [
      [1, 2, 3],
      [1, 2, 3],
    ],
    [
      { a: 1, b: 'x' },
      { b: 'x', a: 1 },
    ],
    [
      { a: { b: [1, { c: 2 }] }, d: false },
      { d: false, a: { b: [1, { c: 2 }] } },
    ],
  ])('%j equals %j', (a, b) => {
    expect(sameValue(a, b)).toBe(true)
    expect(sameValue(b, a)).toBe(true)
  })

  it.each([
    [1, 2],
    [1, '1'],
    [0, false],
    [null, undefined],
    [null, {}],
    [[], {}],
    [
      [1, 2],
      [2, 1],
    ],
    [
      [1, 2],
      [1, 2, 3],
    ],
    [{ a: 1 }, { a: 2 }],
    [{ a: 1 }, { a: 1, b: undefined }],
    [{ a: 1 }, { b: 1 }],
    [{ a: { b: 1 } }, { a: { b: 2 } }],
    [{ a: [1, 2] }, { a: [1, 3] }],
  ])('%j differs from %j', (a, b) => {
    expect(sameValue(a, b)).toBe(false)
    expect(sameValue(b, a)).toBe(false)
  })
})
