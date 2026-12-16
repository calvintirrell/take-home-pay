import { describe, it, expect } from 'vitest'
import { match401k } from './match'
import { calculate } from './calc'
import { DEFAULT_INPUTS, DEFAULT_RATES_2026, DEFAULT_RATES_2027 } from './defaultRates'
import { TAX_YEARS, TAX_YEAR_INFO } from './taxYears'

// Employer 401(k) match. Every expected figure below is worked by hand from the
// plan wording ("X% of what you put in, on the first Y% of pay").

const L26 = TAX_YEAR_INFO[2026].limits
const L27 = TAX_YEAR_INFO[2027].limits

const run = (
  grossSalary: number,
  contrib401k: number,
  matchRatePct: number,
  matchUpToPct: number,
  limits = L26,
) => match401k({ grossSalary, contrib401k, matchRatePct, matchUpToPct }, limits)

describe('the limits the match uses', () => {
  it('are the published figures for each year', () => {
    expect(L26.contrib401k).toBe(24500)
    expect(L26.compLimit401k).toBe(360000)
    expect(L27.contrib401k).toBe(25500)
    expect(L27.compLimit401k).toBe(375000)
  })
})

describe('match401k — no match entered', () => {
  it('reports only your own contribution', () => {
    const m = run(120000, 7200, 0, 0)
    expect(m.configured).toBe(false)
    expect(m.employer).toBe(0)
    expect(m.maxEmployer).toBe(0)
    expect(m.unclaimed).toBe(0)
    expect(m.toFullMatch).toBe(0)
    expect(m.total).toBe(7200)
    expect(m.employeeShare).toBe(1)
    expect(m.employerShare).toBe(0)
  })

  it.each([
    [50, 0],
    [0, 6],
  ])('needs both numbers (rate %d, up to %d)', (rate, upTo) => {
    const m = run(120000, 7200, rate, upTo)
    expect(m.configured).toBe(false)
    expect(m.employer).toBe(0)
  })
})

describe('match401k — 50% of the first 6% on a $120,000 salary', () => {
  // 6% of $120,000 = $7,200 is matched; half of that = $3,600 is the most the employer adds.
  it('contributing exactly 6% collects the whole match', () => {
    const m = run(120000, 7200, 50, 6)
    expect(m.configured).toBe(true)
    expect(m.eligiblePay).toBe(120000)
    expect(m.fullMatchContribution).toBeCloseTo(7200, 6)
    expect(m.maxEmployer).toBeCloseTo(3600, 6)
    expect(m.employer).toBeCloseTo(3600, 6)
    expect(m.unclaimed).toBeCloseTo(0, 6)
    expect(m.toFullMatch).toBeCloseTo(0, 6)
    expect(m.total).toBeCloseTo(10800, 6)
    expect(m.employeeShare).toBeCloseTo(2 / 3, 9)
    expect(m.employerShare).toBeCloseTo(1 / 3, 9)
    expect(m.shareOfSalary).toBeCloseTo(0.06, 9)
  })

  it('contributing 3% collects half of it and leaves the rest unclaimed', () => {
    const m = run(120000, 3600, 50, 6)
    expect(m.employer).toBeCloseTo(1800, 6)
    expect(m.unclaimed).toBeCloseTo(1800, 6)
    expect(m.toFullMatch).toBeCloseTo(3600, 6)
    expect(m.total).toBeCloseTo(5400, 6)
  })

  it('contributing nothing collects nothing', () => {
    const m = run(120000, 0, 50, 6)
    expect(m.employer).toBe(0)
    expect(m.unclaimed).toBeCloseTo(3600, 6)
    expect(m.toFullMatch).toBeCloseTo(7200, 6)
    expect(m.total).toBe(0)
    expect(m.employeeShare).toBe(0)
    expect(m.employerShare).toBe(0)
  })

  it('contributing the maximum earns no more than the 6% level does', () => {
    const m = run(120000, 24500, 50, 6)
    expect(m.employer).toBeCloseTo(3600, 6)
    expect(m.unclaimed).toBeCloseTo(0, 6)
    expect(m.total).toBeCloseTo(28100, 6)
    expect(m.shareOfLimit).toBe(1)
    expect(m.roomLeft).toBe(0)
    expect(m.overLimit).toBe(0)
  })
})

describe('match401k — other plan shapes', () => {
  it('dollar for dollar on the first 4%', () => {
    // 4% of $100,000 = $4,000 matched in full.
    const m = run(100000, 10000, 100, 4)
    expect(m.employer).toBeCloseTo(4000, 6)
    expect(m.maxEmployer).toBeCloseTo(4000, 6)
    expect(m.total).toBeCloseTo(14000, 6)
  })

  it('accepts fractional percentages', () => {
    // 4.5% of $80,000 = $3,600; 62.5% of that = $2,250.
    const m = run(80000, 5000, 62.5, 4.5)
    expect(m.fullMatchContribution).toBeCloseTo(3600, 6)
    expect(m.employer).toBeCloseTo(2250, 6)
  })

  it('never matches on more than all of your pay', () => {
    // "Up to 250%" is read as 100% of pay.
    const m = run(50000, 20000, 100, 250)
    expect(m.fullMatchContribution).toBe(50000)
    expect(m.employer).toBe(20000)
  })
})

describe('match401k — the compensation limit', () => {
  it('2026: pay above $360,000 earns no further match', () => {
    // 6% of $360,000 = $21,600; half = $10,800.
    const m = run(500000, 24500, 50, 6)
    expect(m.eligiblePay).toBe(360000)
    expect(m.fullMatchContribution).toBeCloseTo(21600, 6)
    expect(m.employer).toBeCloseTo(10800, 6)
    expect(run(900000, 24500, 50, 6).employer).toBeCloseTo(10800, 6)
  })

  it('2027: the limit is $375,000', () => {
    // 6% of $375,000 = $22,500; half = $11,250.
    const m = run(500000, 25500, 50, 6, L27)
    expect(m.eligiblePay).toBe(375000)
    expect(m.employer).toBeCloseTo(11250, 6)
  })

  it('pay below the limit is used in full', () => {
    expect(run(359999, 24500, 50, 6).eligiblePay).toBe(359999)
  })
})

describe('match401k — your contribution against the employee limit', () => {
  it('reports the share used and the room left', () => {
    const m = run(120000, 7200, 0, 0)
    expect(m.employeeLimit).toBe(24500)
    expect(m.shareOfLimit).toBeCloseTo(7200 / 24500, 9)
    expect(m.roomLeft).toBe(17300)
    expect(m.overLimit).toBe(0)
  })

  it('flags an entry over the limit', () => {
    const m = run(200000, 30000, 0, 0)
    expect(m.overLimit).toBe(5500)
    expect(m.roomLeft).toBe(0)
    expect(m.shareOfLimit).toBeGreaterThan(1)
  })

  it('uses the 2027 limit in 2027', () => {
    const m = run(120000, 25500, 0, 0, L27)
    expect(m.employeeLimit).toBe(25500)
    expect(m.shareOfLimit).toBe(1)
    expect(run(120000, 24500, 0, 0, L27).roomLeft).toBe(1000)
  })

  it('the match does not use up any of the employee limit', () => {
    const without = run(120000, 24500, 0, 0)
    const withMatch = run(120000, 24500, 50, 6)
    expect(withMatch.shareOfLimit).toBe(without.shareOfLimit)
    expect(withMatch.roomLeft).toBe(without.roomLeft)
  })
})

describe('match401k — odd inputs', () => {
  it('no salary: no match and no division by zero', () => {
    const m = run(0, 5000, 50, 6)
    expect(m.employer).toBe(0)
    expect(m.maxEmployer).toBe(0)
    expect(m.shareOfSalary).toBe(0)
    expect(m.total).toBe(5000)
  })

  it('treats negative and non-numeric entries as zero', () => {
    const m = run(NaN, -100, -50, Infinity)
    for (const value of Object.values(m)) {
      if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true)
    }
    expect(m.employer).toBe(0)
    expect(m.employee).toBe(0)
    expect(m.configured).toBe(false)
  })
})

describe('match401k — invariants over a grid of inputs', () => {
  const salaries = [0, 40000, 120000, 180000, 360000, 375000, 600000]
  const contributions = [0, 1000, 3600, 7200, 12000, 24500, 25500, 40000]
  const plans: [number, number][] = [
    [0, 0],
    [50, 6],
    [100, 4],
    [100, 6],
    [25, 8],
    [200, 3],
  ]

  it.each(TAX_YEARS)('holds in %d', (year) => {
    const limits = TAX_YEAR_INFO[year].limits
    for (const salary of salaries) {
      for (const [rate, upTo] of plans) {
        let previous = -1
        for (const contribution of contributions) {
          const m = run(salary, contribution, rate, upTo, limits)
          expect(m.employer).toBeGreaterThanOrEqual(0)
          expect(m.employer).toBeLessThanOrEqual(m.maxEmployer + 1e-9)
          expect(m.employer + m.unclaimed).toBeCloseTo(m.maxEmployer, 6)
          expect(m.total).toBeCloseTo(m.employee + m.employer, 6)
          // The match never exceeds rate × your own contribution.
          expect(m.employer).toBeLessThanOrEqual((rate / 100) * contribution + 1e-9)
          // Putting in more never earns less.
          expect(m.employer).toBeGreaterThanOrEqual(previous - 1e-9)
          previous = m.employer
          if (m.total > 0) expect(m.employeeShare + m.employerShare).toBeCloseTo(1, 9)
          // Contributing the amount it asks for collects the whole match.
          const topped = run(salary, contribution + m.toFullMatch, rate, upTo, limits)
          expect(topped.unclaimed).toBeCloseTo(0, 6)
          expect(m.roomLeft - m.overLimit).toBeCloseTo(limits.contrib401k - contribution, 6)
        }
      }
    }
  })
})

describe('the match and the tax engine', () => {
  it.each([
    [2026, DEFAULT_RATES_2026],
    [2027, DEFAULT_RATES_2027],
  ] as const)('entering a match changes no tax or take-home figure (%d)', (_year, rates) => {
    for (const grossSalary of [60000, 120000, 180000, 450000]) {
      const base = { ...DEFAULT_INPUTS, grossSalary }
      const withMatch = { ...base, matchRatePct: 50, matchUpToPct: 6 }
      expect(calculate(withMatch, rates)).toEqual(calculate(base, rates))
    }
  })
})
