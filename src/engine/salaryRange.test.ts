import { describe, it, expect } from 'vitest'
import {
  salaryAtOffset,
  salaryRange,
  SALARY_SLIDER_SPAN,
  SALARY_SLIDER_STEP,
} from './salaryRange'

// The window the Budget tab's salary slider moves in.

describe('salaryRange', () => {
  it('reaches $20,000 either side of the typed salary in $5,000 steps', () => {
    expect(SALARY_SLIDER_SPAN).toBe(20_000)
    expect(SALARY_SLIDER_STEP).toBe(5_000)
    const r = salaryRange(180_000, 180_000)
    expect(r).toEqual({
      anchor: 180_000,
      min: 160_000,
      max: 200_000,
      step: 5_000,
      minOffset: -20_000,
      maxOffset: 20_000,
      offset: 0,
      salary: 180_000,
    })
  })

  it('gives $80,000 to $120,000 for a $100,000 salary', () => {
    const r = salaryRange(100_000, 100_000)
    expect([r.min, r.max]).toEqual([80_000, 120_000])
  })

  it('has nine stops, the typed salary in the middle', () => {
    const r = salaryRange(180_000, 180_000)
    const stops: number[] = []
    for (let o = r.minOffset; o <= r.maxOffset; o += r.step) stops.push(r.anchor + o)
    expect(stops).toEqual([
      160_000, 165_000, 170_000, 175_000, 180_000, 185_000, 190_000, 195_000, 200_000,
    ])
  })

  it.each([
    [160_000, -20_000],
    [175_000, -5_000],
    [180_000, 0],
    [185_000, 5_000],
    [200_000, 20_000],
  ])('places a salary of %i at offset %i', (salary, offset) => {
    const r = salaryRange(180_000, salary)
    expect(r.offset).toBe(offset)
    expect(r.salary).toBe(salary)
  })

  it('keeps the window where it is while the salary moves inside it', () => {
    for (const salary of [160_000, 170_000, 195_000, 200_000]) {
      const r = salaryRange(180_000, salary)
      expect([r.anchor, r.min, r.max]).toEqual([180_000, 160_000, 200_000])
    }
  })

  it('counts stops from the typed salary when it is not a round $5,000', () => {
    const r = salaryRange(182_500, 187_500)
    expect([r.min, r.max]).toEqual([162_500, 202_500])
    expect(r.offset).toBe(5_000)
    expect(r.salary).toBe(187_500)
    // the typed salary is itself a stop
    expect(salaryRange(182_500, 182_500).offset).toBe(0)
  })

  it('snaps a salary between stops to the nearest one and clamps one outside', () => {
    expect(salaryRange(180_000, 187_000).salary).toBe(185_000)
    expect(salaryRange(180_000, 188_000).salary).toBe(190_000)
    expect(salaryRange(180_000, 250_000).salary).toBe(200_000)
    expect(salaryRange(180_000, 90_000).salary).toBe(160_000)
  })

  it('never reaches below zero for a small salary, and keeps it as a stop', () => {
    const r = salaryRange(12_000, 12_000)
    expect(r.min).toBe(2_000)
    expect(r.minOffset).toBe(-10_000)
    expect(r.max).toBe(32_000)
    expect(r.offset).toBe(0)

    const tiny = salaryRange(3_000, 3_000)
    expect([tiny.min, tiny.minOffset, tiny.max]).toEqual([3_000, 0, 23_000])
    expect(Object.is(tiny.minOffset, -0)).toBe(false)

    const zero = salaryRange(0, 0)
    expect([zero.min, zero.max, zero.offset]).toEqual([0, 20_000, 0])
    expect(Object.is(zero.offset, -0)).toBe(false)
  })

  it.each([NaN, Infinity, -5_000])('treats a bad salary (%s) as zero', (bad) => {
    const r = salaryRange(bad, bad)
    expect([r.anchor, r.min, r.max, r.salary]).toEqual([0, 0, 20_000, 0])
  })
})

describe('salaryAtOffset', () => {
  it('turns a slider position into a salary', () => {
    expect(salaryAtOffset(180_000, 0)).toBe(180_000)
    expect(salaryAtOffset(180_000, 5_000)).toBe(185_000)
    expect(salaryAtOffset(180_000, -20_000)).toBe(160_000)
  })

  it('keeps the salary inside the window', () => {
    expect(salaryAtOffset(180_000, 60_000)).toBe(200_000)
    expect(salaryAtOffset(180_000, -60_000)).toBe(160_000)
    expect(salaryAtOffset(12_000, -20_000)).toBe(2_000)
    expect(salaryAtOffset(180_000, NaN)).toBe(180_000)
  })
})
