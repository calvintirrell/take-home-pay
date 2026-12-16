import { describe, it, expect } from 'vitest'
import { calculate } from './calc'
import {
  DEFAULT_INPUTS,
  DEFAULT_RATES_2026,
  DEFAULT_RATES_2027,
  NO_RSU_SCHEDULE,
} from './defaultRates'
import {
  DEFAULT_RSU_YEARS,
  MAX_RSU_YEARS,
  RSU_PATTERNS,
  isRsuPattern,
  normalizeRsuPercents,
  normalizeRsuYears,
  presetPercents,
  rsuSchedule,
  rsuVestForYear,
  type RsuPattern,
  type RsuScheduleInputs,
} from './rsuSchedule'
import type { Inputs, LocationKey, RateTables } from './types'

// RSU vesting schedules. Every expected figure is a percentage of a round grant
// worked by hand.

const KEYS: LocationKey[] = ['nyc', 'seattle', 'sfBay']
const YEARS: [number, RateTables][] = [
  [2026, DEFAULT_RATES_2026],
  [2027, DEFAULT_RATES_2027],
]
const ALL_LENGTHS = [1, 2, 3, 4, 5]

const schedule = (more: Partial<RsuScheduleInputs>) =>
  rsuSchedule({
    rsuGrant: 60000,
    rsuVestYears: 3,
    rsuPattern: 'front',
    rsuCustomPcts: [0, 0, 0, 0, 0],
    rsuYear: 1,
    ...more,
  })

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)

describe('built-in vesting patterns', () => {
  it('offers equal, front-loaded, back-loaded and custom, over 1 to 5 years', () => {
    expect([...RSU_PATTERNS]).toEqual(['equal', 'front', 'back', 'custom'])
    expect(MAX_RSU_YEARS).toBe(5)
    expect(DEFAULT_RSU_YEARS).toBe(4)
  })

  it.each([
    [1, [100]],
    [2, [60, 40]],
    [3, [45, 35, 20]],
    [4, [40, 30, 20, 10]],
    [5, [30, 25, 20, 15, 10]],
  ])('front-loaded over %d year(s)', (years, expected) => {
    expect(presetPercents('front', years)).toEqual(expected)
  })

  it.each([
    [1, [100]],
    [2, [40, 60]],
    [3, [20, 35, 45]],
    [4, [10, 20, 30, 40]],
    [5, [10, 15, 20, 25, 30]],
  ])('back-loaded over %d year(s)', (years, expected) => {
    expect(presetPercents('back', years)).toEqual(expected)
  })

  it.each([
    [1, 100],
    [2, 50],
    [4, 25],
    [5, 20],
  ])('equal over %d year(s) is %d%% a year', (years, each) => {
    expect(presetPercents('equal', years)).toEqual(Array.from({ length: years }, () => each))
  })

  it('equal over 3 years is a true third each, not 33.33', () => {
    const thirds = presetPercents('equal', 3)
    expect(thirds).toHaveLength(3)
    for (const p of thirds) expect(p).toBeCloseTo(100 / 3, 12)
    expect(sum(thirds)).toBeCloseTo(100, 9)
  })

  it('every pattern adds up to 100 for every length', () => {
    for (const years of ALL_LENGTHS) {
      for (const pattern of ['equal', 'front', 'back'] as const) {
        const percents = presetPercents(pattern, years)
        expect(percents).toHaveLength(years)
        expect(sum(percents)).toBeCloseTo(100, 9)
        for (const p of percents) expect(p).toBeGreaterThan(0)
      }
    }
  })

  it('front-loaded falls year by year and back-loaded is its mirror image', () => {
    for (const years of ALL_LENGTHS) {
      const front = presetPercents('front', years)
      for (let i = 1; i < front.length; i++) expect(front[i]).toBeLessThan(front[i - 1])
      expect(presetPercents('back', years)).toEqual([...front].reverse())
    }
  })

  it('hands out a fresh list each time', () => {
    const a = presetPercents('front', 3)
    a[0] = 0
    expect(presetPercents('front', 3)).toEqual([45, 35, 20])
    expect(presetPercents('back', 3)).toEqual([20, 35, 45])
  })
})

describe('rsuSchedule — a $60,000 grant', () => {
  it('front-loaded over 3 years: 45% / 35% / 20%', () => {
    const s = schedule({})
    expect(s.years).toBe(3)
    expect(s.percents).toEqual([45, 35, 20])
    expect(s.amounts).toEqual([27000, 21000, 12000])
    expect(s.totalPercent).toBe(100)
    expect(s.totalAmount).toBe(60000)
    expect(s.addsUp).toBe(true)
    expect(s.year).toBe(1)
    expect(s.percentThisYear).toBe(45)
    expect(s.vestThisYear).toBe(27000)
  })

  it.each([
    [1, 45, 27000],
    [2, 35, 21000],
    [3, 20, 12000],
  ])('year %d shows %d%% = $%d', (rsuYear, percent, amount) => {
    const s = schedule({ rsuYear })
    expect(s.year).toBe(rsuYear)
    expect(s.percentThisYear).toBe(percent)
    expect(s.vestThisYear).toBe(amount)
  })

  it('back-loaded over 3 years: $12,000 / $21,000 / $27,000', () => {
    expect(schedule({ rsuPattern: 'back' }).amounts).toEqual([12000, 21000, 27000])
  })

  it('equal over 3 years: $20,000 a year', () => {
    const s = schedule({ rsuPattern: 'equal' })
    for (const amount of s.amounts) expect(amount).toBeCloseTo(20000, 6)
    expect(s.totalAmount).toBeCloseTo(60000, 6)
    expect(s.addsUp).toBe(true)
  })

  it('equal over 4 years: $15,000 a year', () => {
    expect(schedule({ rsuPattern: 'equal', rsuVestYears: 4 }).amounts).toEqual([
      15000, 15000, 15000, 15000,
    ])
  })

  it('all in one year', () => {
    for (const rsuPattern of ['equal', 'front', 'back'] as const) {
      expect(schedule({ rsuPattern, rsuVestYears: 1 }).amounts).toEqual([60000])
    }
  })
})

describe('rsuSchedule — custom percentages', () => {
  it('uses one figure per year of the vesting period', () => {
    const s = schedule({
      rsuGrant: 80000,
      rsuVestYears: 4,
      rsuPattern: 'custom',
      rsuCustomPcts: [50, 30, 15, 5, 0],
    })
    expect(s.percents).toEqual([50, 30, 15, 5])
    expect(s.amounts).toEqual([40000, 24000, 12000, 4000])
    expect(s.addsUp).toBe(true)
    expect(s.totalAmount).toBe(80000)
  })

  it('a schedule stated in quarters is entered as its yearly totals', () => {
    // 45% at the first anniversary, then 8.75% a quarter, then 5% a quarter.
    const s = schedule({
      rsuPattern: 'custom',
      rsuCustomPcts: [45, 4 * 8.75, 4 * 5, 0, 0],
    })
    expect(s.percents).toEqual([45, 35, 20])
    expect(s.amounts).toEqual([27000, 21000, 12000])
    expect(s.addsUp).toBe(true)
  })

  it('ignores figures beyond the vesting period', () => {
    const s = schedule({ rsuPattern: 'custom', rsuCustomPcts: [50, 50, 25, 25, 25] })
    expect(s.percents).toEqual([50, 50, 25])
    expect(
      schedule({ rsuPattern: 'custom', rsuCustomPcts: [50, 50, 25, 25, 25], rsuVestYears: 2 })
        .percents,
    ).toEqual([50, 50])
  })

  it('says so when they do not add up to 100, and still uses them as entered', () => {
    const short = schedule({ rsuPattern: 'custom', rsuCustomPcts: [40, 30, 0, 0, 0] })
    expect(short.totalPercent).toBe(70)
    expect(short.addsUp).toBe(false)
    expect(short.amounts).toEqual([24000, 18000, 0])
    expect(short.totalAmount).toBe(42000)

    const over = schedule({ rsuPattern: 'custom', rsuCustomPcts: [50, 35, 20, 0, 0] })
    expect(over.totalPercent).toBe(105)
    expect(over.addsUp).toBe(false)
    expect(over.vestThisYear).toBe(30000)
  })

  it('accepts thirds written to two places as adding up', () => {
    const s = schedule({ rsuPattern: 'custom', rsuCustomPcts: [33.33, 33.33, 33.33, 0, 0] })
    expect(s.addsUp).toBe(true)
    expect(schedule({ rsuPattern: 'custom', rsuCustomPcts: [33, 33, 33, 0, 0] }).addsUp).toBe(
      false,
    )
  })

  it('a missing or short list reads as zeros', () => {
    const s = schedule({ rsuPattern: 'custom', rsuCustomPcts: [100] })
    expect(s.percents).toEqual([100, 0, 0])
    expect(schedule({ rsuPattern: 'custom', rsuCustomPcts: [] }).totalAmount).toBe(0)
  })
})

describe('rsuSchedule — odd inputs', () => {
  it.each([
    [0, 1],
    [-2, 1],
    [1.5, 1],
    [NaN, 1],
    [3, 3],
    [4, 3],
    [99, 3],
  ])('year %d on a 3-year schedule shows year %d', (rsuYear, shown) => {
    expect(schedule({ rsuYear }).year).toBe(shown)
  })

  it.each([0, -1, 6, 2.5, NaN, Infinity])(
    'a vesting period of %d falls back to 4 years',
    (n) => {
      expect(schedule({ rsuVestYears: n }).years).toBe(4)
      expect(normalizeRsuYears(n)).toBe(4)
    },
  )

  it('normalizeRsuYears keeps 1 to 5 and rejects non-numbers', () => {
    for (const n of ALL_LENGTHS) expect(normalizeRsuYears(n)).toBe(n)
    for (const n of ['3', null, undefined, {}]) expect(normalizeRsuYears(n)).toBe(4)
  })

  it('normalizeRsuPercents pads to five, caps at 100 and drops bad figures', () => {
    expect(normalizeRsuPercents([45, 35, 20])).toEqual([45, 35, 20, 0, 0])
    expect(normalizeRsuPercents([150, -5, NaN, Infinity, 8.75, 99])).toEqual([
      100, 0, 0, 0, 8.75,
    ])
    expect(normalizeRsuPercents('45-35-20')).toEqual([0, 0, 0, 0, 0])
    expect(normalizeRsuPercents(undefined)).toEqual([0, 0, 0, 0, 0])
  })

  it.each([0, -5000, NaN, Infinity])('a grant of %d is worth nothing', (rsuGrant) => {
    const s = schedule({ rsuGrant })
    expect(s.totalAmount).toBe(0)
    expect(s.vestThisYear).toBe(0)
    expect(s.percents).toEqual([45, 35, 20]) // the split itself still shows
  })

  it('an unknown pattern is read as equal', () => {
    const s = schedule({ rsuPattern: 'sideways' as RsuPattern, rsuVestYears: 4 })
    expect(s.percents).toEqual([25, 25, 25, 25])
    expect(isRsuPattern('sideways')).toBe(false)
    for (const p of RSU_PATTERNS) expect(isRsuPattern(p)).toBe(true)
  })
})

describe('rsuSchedule — invariants over every built-in schedule', () => {
  it('the years add back up to the grant and the shown year is one of them', () => {
    for (const rsuGrant of [0, 12345.67, 60000, 250000]) {
      for (const rsuVestYears of ALL_LENGTHS) {
        for (const rsuPattern of ['equal', 'front', 'back'] as const) {
          for (let rsuYear = 1; rsuYear <= rsuVestYears; rsuYear++) {
            const s = schedule({ rsuGrant, rsuVestYears, rsuPattern, rsuYear })
            expect(s.amounts).toHaveLength(rsuVestYears)
            expect(s.totalAmount).toBeCloseTo(rsuGrant, 6)
            expect(s.addsUp).toBe(true)
            expect(s.vestThisYear).toBe(s.amounts[rsuYear - 1])
            expect(s.vestThisYear).toBeCloseTo((rsuGrant * s.percentThisYear) / 100, 9)
          }
        }
      }
    }
  })
})

describe('rsuVestForYear', () => {
  const on: Inputs = {
    ...DEFAULT_INPUTS,
    rsuVest: 9999,
    rsuUseSchedule: true,
    rsuGrant: 60000,
    rsuVestYears: 3,
    rsuPattern: 'front',
    rsuYear: 2,
  }

  it('switched on: the grant’s share for the year, whatever was typed', () => {
    expect(rsuVestForYear(on)).toBe(21000)
  })

  it('switched off: the typed amount, whatever the schedule says', () => {
    expect(rsuVestForYear({ ...on, rsuUseSchedule: false })).toBe(9999)
  })

  it('off by default', () => {
    expect(DEFAULT_INPUTS.rsuUseSchedule).toBe(false)
    expect(NO_RSU_SCHEDULE.rsuUseSchedule).toBe(false)
    expect(rsuVestForYear(DEFAULT_INPUTS)).toBe(0)
  })
})

describe('the schedule and the tax engine', () => {
  const grant = {
    rsuUseSchedule: true,
    rsuGrant: 60000,
    rsuVestYears: 3,
    rsuPattern: 'front' as RsuPattern,
  }

  it.each(YEARS)(
    '%d: a scheduled year gives the same results as typing that amount',
    (_year, rates) => {
      const typedByYear = [27000, 21000, 12000]
      for (const grossSalary of [90000, 180000, 400000]) {
        for (let rsuYear = 1; rsuYear <= 3; rsuYear++) {
          const scheduled = calculate(
            { ...DEFAULT_INPUTS, grossSalary, ...grant, rsuYear },
            rates,
          )
          const typed = calculate(
            { ...DEFAULT_INPUTS, grossSalary, rsuVest: typedByYear[rsuYear - 1] },
            rates,
          )
          expect(scheduled).toEqual(typed)
          for (const key of KEYS) {
            expect(scheduled[key].income.rsuVest).toBe(typedByYear[rsuYear - 1])
          }
        }
      }
    },
  )

  it.each(YEARS)('%d: the three years together bring in the whole grant', (_year, rates) => {
    let total = 0
    for (let rsuYear = 1; rsuYear <= 3; rsuYear++) {
      total += calculate({ ...DEFAULT_INPUTS, ...grant, rsuYear }, rates).seattle.income
        .rsuVest
    }
    expect(total).toBe(60000)
  })

  it.each(YEARS)(
    '%d: a front-loaded first year is taxed more than a back-loaded one',
    (_y, rates) => {
      const front = calculate({ ...DEFAULT_INPUTS, ...grant, rsuYear: 1 }, rates)
      const back = calculate(
        { ...DEFAULT_INPUTS, ...grant, rsuPattern: 'back', rsuYear: 1 },
        rates,
      )
      for (const key of KEYS) {
        expect(front[key].supplemental.gross).toBe(27000)
        expect(back[key].supplemental.gross).toBe(12000)
        expect(front[key].taxes.subtotal).toBeGreaterThan(back[key].taxes.subtotal)
        expect(front[key].cashTakeHome).toBeGreaterThan(back[key].cashTakeHome)
      }
    },
  )

  it('switching the schedule off goes back to the typed amount', () => {
    const typed = calculate({ ...DEFAULT_INPUTS, rsuVest: 5000 }, DEFAULT_RATES_2026)
    const off = calculate(
      { ...DEFAULT_INPUTS, rsuVest: 5000, ...grant, rsuUseSchedule: false },
      DEFAULT_RATES_2026,
    )
    expect(off).toEqual(typed)
  })

  it('the schedule fields change nothing while it is off', () => {
    const base = calculate(DEFAULT_INPUTS, DEFAULT_RATES_2026)
    const fiddled = calculate(
      {
        ...DEFAULT_INPUTS,
        rsuGrant: 500000,
        rsuVestYears: 2,
        rsuPattern: 'custom',
        rsuCustomPcts: [90, 10, 0, 0, 0],
        rsuYear: 2,
      },
      DEFAULT_RATES_2026,
    )
    expect(fiddled).toEqual(base)
    expect(base.nyc.cashTakeHome).toBeCloseTo(98972.22, 2)
    expect(base.seattle.cashTakeHome).toBeCloseTo(110172, 2)
    expect(base.sfBay.cashTakeHome).toBeCloseTo(100013.4, 2)
  })
})
