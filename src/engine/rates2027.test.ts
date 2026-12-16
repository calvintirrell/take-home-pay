import { describe, it, expect } from 'vitest'
import { bracketTax, calculate, ficaTax } from './calc'
import {
  DEFAULT_INPUTS,
  DEFAULT_RATES_2026,
  DEFAULT_RATES_2027,
  NO_ITEMIZED,
  NO_MATCH,
  NO_PREMIUMS,
  NO_RSU_SCHEDULE,
} from './defaultRates'
import { TAX_YEARS, TAX_YEAR_INFO } from './taxYears'
import type { Bracket, FilingStatus, Inputs } from './types'

const R27 = DEFAULT_RATES_2027
const SINGLE: FilingStatus = 'Single'
const MFJ: FilingStatus = 'Married Filing Jointly'

// ---------------------------------------------------------------------------
// 1. Shape checks — every year's tables must be well-formed.
// ---------------------------------------------------------------------------
describe.each(TAX_YEARS)('rate tables are well-formed — %i', (year) => {
  const rates = TAX_YEAR_INFO[year].rates
  const tables: [string, Bracket[]][] = [
    ['federal', rates.federal],
    ['nyState', rates.nyState],
    ['nycResident', rates.nycResident],
    ['caState', rates.caState],
  ]

  it.each(tables)('%s starts at $0 and ascends with non-decreasing rates', (_name, table) => {
    expect(table[0].singleThreshold).toBe(0)
    expect(table[0].marriedThreshold).toBe(0)
    for (let i = 1; i < table.length; i++) {
      expect(table[i].singleThreshold).toBeGreaterThan(table[i - 1].singleThreshold)
      expect(table[i].marriedThreshold).toBeGreaterThan(table[i - 1].marriedThreshold)
      expect(table[i].rate).toBeGreaterThan(table[i - 1].rate)
      // A joint bracket never starts below the single one.
      expect(table[i].marriedThreshold).toBeGreaterThanOrEqual(table[i].singleThreshold)
    }
  })

  it('has every parameter as a finite positive number', () => {
    for (const [key, value] of Object.entries(rates.params)) {
      const numbers = typeof value === 'number' ? [value] : [value.single, value.married]
      for (const n of numbers) {
        expect(Number.isFinite(n), key).toBe(true)
        expect(n, key).toBeGreaterThan(0)
      }
    }
  })
})

// ---------------------------------------------------------------------------
// 2. Transcription checks against the published tables. The IRS and the EDD
//    print the cumulative tax at the bottom of each bracket; if any threshold or
//    rate here were mistyped, the engine's running total would miss it.
// ---------------------------------------------------------------------------
describe('2027 federal table reproduces Rev. Proc. 2026-35 base amounts', () => {
  // "$X plus N% of the excess over $T" → [T, X]
  const single: [number, number][] = [
    [12800, 1280.0],
    [52025, 5987.0],
    [109125, 18549.0],
    [208325, 42357.0],
    [264550, 60349.0],
    [661375, 199237.75],
  ]
  const married: [number, number][] = [
    [25600, 2560.0],
    [104050, 11974.0],
    [218250, 37098.0],
    [416650, 84714.0],
    [529100, 120698.0],
    [793650, 213290.5],
  ]

  it.each(single)('Single: tax on %i of taxable income is %f', (threshold, base) => {
    expect(bracketTax(threshold, R27.federal, SINGLE)).toBeCloseTo(base, 6)
  })

  it.each(married)('MFJ: tax on %i of taxable income is %f', (threshold, base) => {
    expect(bracketTax(threshold, R27.federal, MFJ)).toBeCloseTo(base, 6)
  })

  it('applies the top 37% rate above the last threshold', () => {
    expect(bracketTax(761375, R27.federal, SINGLE)).toBeCloseTo(199237.75 + 0.37 * 100000, 6)
    expect(bracketTax(893650, R27.federal, MFJ)).toBeCloseTo(213290.5 + 0.37 * 100000, 6)
  })
})

describe('2027 California table reproduces the EDD 2027 withholding schedule', () => {
  // The EDD's Method B annual tables are the income-tax schedule × 1.1, so the
  // printed "plus" amount at each threshold is 1.1 × our cumulative tax (to the cent).
  const single: [number, number][] = [
    [11456, 126.02],
    [27157, 471.44],
    [42861, 1162.42],
    [59498, 2260.46],
    [75197, 3641.97],
    [384109, 35243.67],
    [460927, 43947.15],
    [768213, 82142.8],
  ]
  const married: [number, number][] = [
    [22912, 252.03],
    [54314, 942.87],
    [85722, 2324.82],
    [118996, 4520.9],
    [150394, 7283.92],
    [768218, 70487.32],
    [921854, 87894.28],
  ]

  it.each(single)('Single: threshold %i', (threshold, eddPlus) => {
    expect(Math.abs(bracketTax(threshold, R27.caState, SINGLE) * 1.1 - eddPlus)).toBeLessThan(
      0.011,
    )
  })

  // The EDD's joint table drops fractions of a cent bracket by bracket, so its
  // printed totals drift up to 1.6 cents below the exact figure. Two cents of
  // slack covers that; the joint thresholds themselves are pinned exactly by the
  // doubling check below plus the tight single-filer check above.
  it.each(married)('MFJ: threshold %i', (threshold, eddPlus) => {
    expect(Math.abs(bracketTax(threshold, R27.caState, MFJ) * 1.1 - eddPlus)).toBeLessThan(
      0.02,
    )
  })

  it('every joint threshold is exactly double the single one', () => {
    for (const b of R27.caState) {
      expect(b.marriedThreshold).toBe(b.singleThreshold * 2)
    }
  })
})

describe('2027 parameters', () => {
  const p = R27.params

  it('uses the published 2027 figures', () => {
    expect(p.fedStdDeduction).toEqual({ single: 16600, married: 33200 })
    expect(p.caStdDeduction).toEqual({ single: 5900, married: 11800 })
    expect(p.caExemptionCredit).toEqual({ single: 158, married: 316 })
    expect(p.ssWageBase).toBe(192300)
    expect(p.waPfmlWageCap).toBe(192300)
    expect(p.caSdiRate).toBe(0.014)
    expect(p.nyPflRate).toBe(0.00452)
    expect(p.nyPflAnnualCap).toBe(451.81)
  })

  it('WA PFML employee rate is 70.7% of the 1.2% premium', () => {
    expect(p.waPfmlRate).toBeCloseTo(0.012 * 0.707, 12)
  })

  it('maximum Social Security tax is $11,922.60', () => {
    // 6.2% × $192,300, the figure in the SSA announcement.
    expect(p.ssRate * p.ssWageBase).toBeCloseTo(11922.6, 6)
    expect(ficaTax(192300, p, SINGLE)).toBeCloseTo(11922.6 + 0.0145 * 192300, 6)
  })

  it('NY cut the five lowest rates by a further 0.1 point and nothing else', () => {
    R27.nyState.forEach((b, i) => {
      const prev = DEFAULT_RATES_2026.nyState[i]
      expect(b.singleThreshold).toBe(prev.singleThreshold)
      expect(b.marriedThreshold).toBe(prev.marriedThreshold)
      expect(b.rate).toBeCloseTo(i < 5 ? prev.rate - 0.001 : prev.rate, 12)
    })
    expect(p.nyStdDeduction).toEqual(DEFAULT_RATES_2026.params.nyStdDeduction)
  })

  it('NYC is unchanged from 2026', () => {
    expect(R27.nycResident).toEqual(DEFAULT_RATES_2026.nycResident)
  })

  it('leaves the statutory FICA rates and Additional Medicare thresholds alone', () => {
    const p26 = DEFAULT_RATES_2026.params
    expect(p.ssRate).toBe(p26.ssRate)
    expect(p.medicareRate).toBe(p26.medicareRate)
    expect(p.addlMedicareRate).toBe(p26.addlMedicareRate)
    expect(p.addlMedicareThreshold).toEqual(p26.addlMedicareThreshold)
    expect(p.waCaresRate).toBe(p26.waCaresRate)
  })
})

// ---------------------------------------------------------------------------
// 3. Full-model golden values from an independent oracle. The oracle parses the
//    federal and California tables out of the official documents' text and uses
//    their own "base amount + rate × excess" rows, so it shares neither the
//    typed-in numbers nor the algorithm with this engine.
// ---------------------------------------------------------------------------
interface Expected {
  taxes: number
  cash: number
  saved: number
}
interface Scenario {
  name: string
  input: Inputs
  fed: number
  fica: number
  nyc: Expected
  seattle: Expected
  sf: Expected
}

const mk = (
  gross: number,
  mfj: boolean,
  [k, hsa, hfsa, dc, ira, other]: number[],
): Inputs => ({
  ...NO_ITEMIZED,
  ...NO_MATCH,
  ...NO_PREMIUMS,
  ...NO_RSU_SCHEDULE,
  grossSalary: gross,
  bonus: 0,
  rsuVest: 0,
  filingStatus: mfj ? MFJ : SINGLE,
  contrib401k: k,
  hsa,
  healthFsa: hfsa,
  dependentCareFsa: dc,
  traditionalIra: ira,
  otherPreTax: other,
})

const SCENARIOS: Scenario[] = [
  {
    name: '$10k Single (below standard deduction)',
    input: mk(10000, false, [0, 0, 0, 0, 0, 0]),
    fed: 0,
    fica: 765,
    nyc: { taxes: 947.76, cash: 9052.24, saved: 0 },
    seattle: { taxes: 907.84, cash: 9092.16, saved: 0 },
    sf: { taxes: 905.0, cash: 9095.0, saved: 0 },
  },
  {
    name: '$40k Single',
    input: mk(40000, false, [0, 0, 0, 0, 0, 0]),
    fed: 2552,
    fica: 3060,
    nyc: { taxes: 8449.55, cash: 31550.45, saved: 0 },
    seattle: { taxes: 6183.36, cash: 33816.64, saved: 0 },
    sf: { taxes: 6720.3, cash: 33279.7, saved: 0 },
  },
  {
    name: '$80k Single, modest contributions',
    input: mk(80000, false, [8000, 2000, 1000, 0, 0, 1000]),
    fed: 5912,
    fica: 5814,
    nyc: { taxes: 17303.37, cash: 50696.63, saved: 3984.62 },
    seattle: { taxes: 12868.72, cash: 55131.28, saved: 2883.5 },
    sf: { taxes: 15111.12, cash: 52888.88, saved: 3683.5 },
  },
  {
    name: '$180k Single (default inputs)',
    input: mk(180000, false, [24500, 4400, 0, 0, 0, 0]),
    fed: 24639,
    fica: 13433.4,
    nyc: { taxes: 51677.49, cash: 99422.51, saved: 10068.96 },
    seattle: { taxes: 40643.52, cash: 110456.48, saved: 7272.6 },
    sf: { taxes: 50664.76, cash: 100435.24, saved: 9551.1 },
  },
  {
    name: '$180k Single, 2027 contribution maxes',
    input: mk(180000, false, [25500, 4500, 0, 0, 0, 0]),
    fed: 24375,
    fica: 13425.75,
    nyc: { taxes: 51299.4, cash: 98700.6, saved: 10447.05 },
    seattle: { taxes: 40371.87, cash: 109628.13, saved: 7544.25 },
    sf: { taxes: 50300.11, cash: 99699.89, saved: 9915.75 },
  },
  {
    name: '$500k Single (SS cap, Additional Medicare)',
    input: mk(500000, false, [25500, 4500, 0, 0, 0, 3000]),
    fed: 125396.5,
    fica: 21696.35,
    nyc: { taxes: 193822.22, cash: 273177.78, saved: 15265.83 },
    seattle: { taxes: 151624.32, cash: 315375.68, saved: 11726.25 },
    sf: { taxes: 194414.85, cash: 272585.15, saved: 14946.75 },
  },
  {
    name: '$1M Single (top brackets)',
    input: mk(1000000, false, [25500, 4500, 0, 0, 0, 0]),
    fed: 307287,
    fica: 33516.85,
    nyc: { taxes: 441485.0, cash: 528515.0, saved: 14423.55 },
    seattle: { taxes: 348235.32, cash: 621764.68, saved: 11205.75 },
    sf: { taxes: 453968.72, cash: 516031.28, saved: 14342.25 },
  },
  {
    name: '$150k MFJ',
    input: mk(150000, true, [10000, 0, 0, 0, 0, 0]),
    fed: 12579,
    fica: 11475,
    nyc: { taxes: 35322.27, cash: 104677.73, saved: 3117.6 },
    seattle: { taxes: 26196.6, cash: 113803.4, saved: 2200.0 },
    sf: { taxes: 30684.24, cash: 109315.76, saved: 3000.0 },
  },
  {
    name: '$260k MFJ, family contributions',
    input: mk(260000, true, [25500, 9000, 3500, 7500, 0, 0]),
    fed: 28969,
    fica: 15402.6,
    nyc: { taxes: 62660.49, cash: 151839.51, saved: 14963.58 },
    seattle: { taxes: 47511.07, cash: 166988.93, saved: 10561.0 },
    sf: { taxes: 60018.82, cash: 154481.18, saved: 13955.5 },
  },
  {
    name: '$600k MFJ',
    input: mk(600000, true, [25500, 9000, 0, 7500, 0, 4200]),
    fed: 117978,
    fica: 23286.15,
    nyc: { taxes: 194636.48, cash: 359163.52, saved: 21356.86 },
    seattle: { taxes: 146375.62, cash: 407424.38, saved: 16401.45 },
    sf: { taxes: 193226.27, cash: 360573.73, saved: 19861.05 },
  },
]

// The oracle rounds to cents, so agreement means within half a cent.
const near = (actual: number, expected: number) =>
  expect(Math.abs(actual - expected)).toBeLessThan(0.0051)

describe.each(SCENARIOS)('2027 cross-validation — $name', (s) => {
  const r = calculate(s.input, R27)

  it('federal income tax and FICA', () => {
    near(r.nyc.taxes.federalIncome, s.fed)
    near(r.nyc.taxes.fica, s.fica)
    // Shared by all three locations.
    expect(r.seattle.taxes.federalIncome).toBe(r.nyc.taxes.federalIncome)
    expect(r.sfBay.taxes.fica).toBe(r.nyc.taxes.fica)
  })

  it.each([
    ['nyc', 'nyc'],
    ['seattle', 'seattle'],
    ['sfBay', 'sf'],
  ] as const)('%s taxes, cash take-home and tax saved', (engineKey, oracleKey) => {
    near(r[engineKey].taxes.subtotal, s[oracleKey].taxes)
    near(r[engineKey].cashTakeHome, s[oracleKey].cash)
    near(r[engineKey].taxSavedByContrib, s[oracleKey].saved)
  })
})

// ---------------------------------------------------------------------------
// 4. Year-over-year sanity — the direction of each change is known.
// ---------------------------------------------------------------------------
describe('2027 vs 2026 on the same inputs', () => {
  const y26 = calculate(DEFAULT_INPUTS, DEFAULT_RATES_2026)
  const y27 = calculate(DEFAULT_INPUTS, R27)

  it('leaves the 2026 golden values untouched', () => {
    expect(y26.nyc.cashTakeHome).toBeCloseTo(98972.22, 2)
    expect(y26.seattle.cashTakeHome).toBeCloseTo(110172, 2)
    expect(y26.sfBay.cashTakeHome).toBeCloseTo(100013.4, 2)
  })

  it('federal income tax falls (wider brackets, bigger standard deduction)', () => {
    expect(y27.nyc.taxes.federalIncome).toBeLessThan(y26.nyc.taxes.federalIncome)
  })

  it('NY state tax falls (rate cut); NYC tax is identical', () => {
    expect(y27.nyc.taxes.stateIncome).toBeLessThan(y26.nyc.taxes.stateIncome)
    expect(y27.nyc.taxes.cityLocal).toBeCloseTo(y26.nyc.taxes.cityLocal, 9)
  })

  it('payroll surcharges rise: CA SDI, WA PFML, NY PFL', () => {
    expect(y27.sfBay.taxes.caSdi).toBeGreaterThan(y26.sfBay.taxes.caSdi)
    expect(y27.seattle.taxes.waPfml).toBeGreaterThan(y26.seattle.taxes.waPfml)
    expect(y27.nyc.taxes.nyPfl).toBeGreaterThan(y26.nyc.taxes.nyPfl)
    expect(y27.seattle.taxes.waCares).toBe(y26.seattle.taxes.waCares)
  })

  it('FICA is unchanged below both wage bases and higher above the 2026 base', () => {
    expect(y27.nyc.taxes.fica).toBeCloseTo(y26.nyc.taxes.fica, 9)
    const high = { ...DEFAULT_INPUTS, grossSalary: 250000, hsa: 0 }
    const f26 = calculate(high, DEFAULT_RATES_2026).nyc.taxes.fica
    const f27 = calculate(high, R27).nyc.taxes.fica
    expect(f27 - f26).toBeCloseTo(0.062 * (192300 - 184500), 6)
  })

  it('cash take-home is higher in every location', () => {
    expect(y27.nyc.cashTakeHome).toBeGreaterThan(y26.nyc.cashTakeHome)
    expect(y27.seattle.cashTakeHome).toBeGreaterThan(y26.seattle.cashTakeHome)
    expect(y27.sfBay.cashTakeHome).toBeGreaterThan(y26.sfBay.cashTakeHome)
  })
})
