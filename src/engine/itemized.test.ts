import { describe, it, expect } from 'vitest'
import { calculate } from './calc'
import {
  DEFAULT_INPUTS,
  DEFAULT_RATES_2026,
  DEFAULT_RATES_2027,
  NO_MATCH,
  NO_PREMIUMS,
  NO_RSU_SCHEDULE,
} from './defaultRates'
import {
  caItemizedDeduction,
  federalDeduction,
  nyItemizedDeduction,
  saltCapFor,
  type ItemizedAmounts,
} from './itemized'
import { TAX_YEARS, TAX_YEAR_INFO, type TaxYear } from './taxYears'
import type { CalcResults, FilingStatus, Inputs, LocationKey } from './types'

const P26 = DEFAULT_RATES_2026.params
const P27 = DEFAULT_RATES_2027.params
const SINGLE: FilingStatus = 'Single'
const MFJ: FilingStatus = 'Married Filing Jointly'
const KEYS: LocationKey[] = ['nyc', 'seattle', 'sfBay']

const amounts = (
  mortgageInterest: number,
  propertyTax: number,
  charitable: number,
  otherItemized = 0,
): ItemizedAmounts => ({ mortgageInterest, propertyTax, charitable, otherItemized })

const mk = (
  salary: number,
  bonus: number,
  rsuVest: number,
  mfj: boolean,
  [k, hsa, hfsa, dc, ira, other]: number[],
  [mi, pt, ch, oi]: number[],
): Inputs => ({
  ...NO_MATCH,
  ...NO_PREMIUMS,
  ...NO_RSU_SCHEDULE,
  grossSalary: salary,
  bonus,
  rsuVest,
  filingStatus: mfj ? MFJ : SINGLE,
  contrib401k: k,
  hsa,
  healthFsa: hfsa,
  dependentCareFsa: dc,
  traditionalIra: ira,
  otherPreTax: other,
  itemize: true,
  mortgageInterest: mi,
  propertyTax: pt,
  charitable: ch,
  otherItemized: oi,
})

// ---------------------------------------------------------------------------
// 1. The published yearly figures.
// ---------------------------------------------------------------------------
describe('itemized-deduction parameters', () => {
  it('SALT cap rises 1% a year from $40,400, with the threshold', () => {
    expect(P26.saltCap).toBe(40400)
    expect(P26.saltPhaseOutThreshold).toBe(505000)
    expect(P27.saltCap).toBe(40804) // 40,400 × 1.01
    expect(P27.saltPhaseOutThreshold).toBe(510050) // 505,000 × 1.01
    expect(P27.saltCap).toBeCloseTo(P26.saltCap * 1.01, 6)
    expect(P27.saltPhaseOutThreshold).toBeCloseTo(P26.saltPhaseOutThreshold * 1.01, 6)
  })

  it('California limitation thresholds: published 2025 figure, then indexed 3.4%', () => {
    expect(P26.caItemizedLimitThreshold).toEqual({ single: 252203, married: 504411 })
    expect(P27.caItemizedLimitThreshold).toEqual({
      single: Math.round(252203 * 1.034),
      married: Math.round(504411 * 1.034),
    })
  })

  it('statutory amounts are the same in both years', () => {
    for (const p of [P26, P27]) {
      expect(p.nonItemizerCharitableCap).toEqual({ single: 1000, married: 2000 })
      expect(p.nyItemizedAdjustmentStart).toEqual({ single: 100000, married: 200000 })
    }
  })
})

// ---------------------------------------------------------------------------
// 2. The SALT cap.
// ---------------------------------------------------------------------------
describe('saltCapFor', () => {
  it('is the full cap up to the threshold', () => {
    expect(saltCapFor(0, P26)).toBe(40400)
    expect(saltCapFor(300000, P26)).toBe(40400)
    expect(saltCapFor(505000, P26)).toBe(40400)
  })

  it('falls by 30 cents per dollar above the threshold', () => {
    expect(saltCapFor(515000, P26)).toBeCloseTo(40400 - 3000, 9)
    expect(saltCapFor(555000, P26)).toBeCloseTo(40400 - 15000, 9)
    expect(saltCapFor(520050, P27)).toBeCloseTo(40804 - 3000, 9)
  })

  it('stops at the $10,000 floor', () => {
    // 2026: the floor is reached at 505,000 + 30,400 / 0.3 = 606,333.33…
    expect(saltCapFor(606333, P26)).toBeCloseTo(10000.1, 6)
    expect(saltCapFor(606334, P26)).toBe(10000)
    expect(saltCapFor(5_000_000, P26)).toBe(10000)
    expect(saltCapFor(5_000_000, P27)).toBe(10000)
  })
})

// ---------------------------------------------------------------------------
// 3. The federal choice.
// ---------------------------------------------------------------------------
describe('federalDeduction', () => {
  const top26 = 640600 // 37% bracket start, Single, 2026

  it('adds computed state taxes to property tax, then caps', () => {
    const d = federalDeduction(200000, 15000, amounts(0, 12000, 0), SINGLE, P26, top26)
    expect(d.saltPaid).toBe(27000)
    expect(d.saltCap).toBe(40400)
    expect(d.saltAllowed).toBe(27000)

    const capped = federalDeduction(200000, 35000, amounts(0, 12000, 0), SINGLE, P26, top26)
    expect(capped.saltPaid).toBe(47000)
    expect(capped.saltAllowed).toBe(40400)
  })

  it('counts charitable gifts only above 0.5% of AGI', () => {
    // The floor on 200,000 of AGI is 1,000.
    expect(
      federalDeduction(200000, 0, amounts(0, 0, 500), SINGLE, P26, top26).charitableAllowed,
    ).toBe(0)
    expect(
      federalDeduction(200000, 0, amounts(0, 0, 1000), SINGLE, P26, top26).charitableAllowed,
    ).toBe(0)
    expect(
      federalDeduction(200000, 0, amounts(0, 0, 6000), SINGLE, P26, top26).charitableAllowed,
    ).toBe(5000)
  })

  it('itemizes when the total beats the standard deduction, and reports why', () => {
    const d = federalDeduction(
      200000,
      10000,
      amounts(20000, 5000, 6000, 1500),
      SINGLE,
      P26,
      top26,
    )
    // 15,000 SALT + 20,000 interest + 5,000 gifts + 1,500 other
    expect(d.itemized).toBe(41500)
    expect(d.standard).toBe(16100 + 1000) // standard plus the non-itemizer gift allowance
    expect(d.used).toBe('itemized')
    expect(d.amount).toBe(41500)
    expect(d.highIncomeReduction).toBe(0)
  })

  it('keeps the standard deduction when itemizing is smaller', () => {
    const d = federalDeduction(100000, 6000, amounts(3000, 2000, 0), SINGLE, P26, top26)
    expect(d.itemized).toBe(11000)
    expect(d.used).toBe('standard')
    expect(d.amount).toBe(16100)
  })

  it('a tie goes to the standard deduction', () => {
    const d = federalDeduction(100000, 0, amounts(16100, 0, 0), SINGLE, P26, top26)
    expect(d.itemized).toBe(16100)
    expect(d.used).toBe('standard')
  })

  it('non-itemizers add up to $1,000 ($2,000 joint) of gifts to the standard deduction', () => {
    expect(federalDeduction(80000, 0, amounts(0, 0, 400), SINGLE, P26, top26).amount).toBe(
      16500,
    )
    expect(federalDeduction(80000, 0, amounts(0, 0, 5000), SINGLE, P26, top26).amount).toBe(
      17100,
    )
    expect(federalDeduction(80000, 0, amounts(0, 0, 5000), MFJ, P26, 768700).amount).toBe(
      34200,
    )
    expect(federalDeduction(80000, 0, amounts(0, 0, 0), MFJ, P26, 768700).amount).toBe(32200)
  })

  it('trims deductions by 2/37 of the income in the top bracket', () => {
    // AGI 740,600 is 100,000 into the 37% bracket; SALT is at its 10,000 floor.
    const d = federalDeduction(740600, 60000, amounts(50000, 0, 0), SINGLE, P26, top26)
    expect(d.saltAllowed).toBe(10000)
    // Deductions (60,000) are smaller than the 100,000 in the bracket.
    expect(d.highIncomeReduction).toBeCloseTo((2 / 37) * 60000, 9)
    expect(d.itemized).toBeCloseTo(60000 * (35 / 37), 9)
  })

  it('…or of the income in the top bracket when that is smaller', () => {
    // Only 20,000 of income is in the top bracket.
    const d = federalDeduction(660600, 60000, amounts(50000, 0, 0), SINGLE, P26, top26)
    expect(d.highIncomeReduction).toBeCloseTo((2 / 37) * 20000, 9)
  })

  it('does not trim below the top bracket', () => {
    const d = federalDeduction(640600, 60000, amounts(50000, 0, 0), SINGLE, P26, top26)
    expect(d.highIncomeReduction).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// 4. New York — Form IT-196, line 46 worksheets 3 and 4, and line 47.
// ---------------------------------------------------------------------------
describe('nyItemizedDeduction', () => {
  const a = amounts(20000, 10000, 8000, 2000) // total 40,000, of which 8,000 charitable

  it('excludes nothing but state income tax: property tax counts in full', () => {
    expect(nyItemizedDeduction(90000, amounts(0, 70000, 0), SINGLE, P26)).toBe(70000)
  })

  it.each([
    [80000, 40000, 'no cut at or below $100,000'],
    [100000, 40000, 'no cut at exactly $100,000'],
    [110000, 38000, '$10,000 over: 20% of the 25% cut'],
    [125000, 35000, 'half-way through the phase-in'],
    [150000, 30000, 'full 25% cut from $150,000'],
    [475000, 30000, 'still 25% at $475,000'],
    [485000, 28000, '$10,000 into the second tier: 25% + 20% of 25%'],
    [500000, 25000, 'half-way through the second tier'],
    [525000, 20000, '50% at $525,000'],
    [800000, 20000, '50% up to $1M'],
    [1000000, 20000, '50% at exactly $1M'],
    [1000001, 4000, 'above $1M: half of charitable gifts only'],
    [10000000, 4000, 'half of gifts at exactly $10M'],
    [10000001, 2000, 'above $10M: a quarter of gifts only'],
  ])('Single, NYAGI $%i → $%i (%s)', (agi, expected) => {
    expect(nyItemizedDeduction(agi, a, SINGLE, P26)).toBeCloseTo(expected, 6)
  })

  it.each([
    [150000, 40000, 'joint filers are not cut below $200,000'],
    [200000, 40000, 'none at exactly $200,000'],
    [225000, 35000, 'half-way through the joint phase-in'],
    [250000, 30000, 'full 25% from $250,000'],
    [500000, 25000, 'the second tier is the same for all filers'],
    [600000, 20000, '50%'],
  ])('MFJ, NYAGI $%i → $%i (%s)', (agi, expected) => {
    expect(nyItemizedDeduction(agi, a, MFJ, P26)).toBeCloseTo(expected, 6)
  })

  it('rounds the phase-in fraction to four places, as the worksheet does', () => {
    // 12,345 / 50,000 = 0.2469 → 25% × 40,000 × 0.2469 = 2,469.
    expect(nyItemizedDeduction(112345, a, SINGLE, P26)).toBeCloseTo(40000 - 2469, 6)
    // 33,333 / 50,000 = 0.66666 → 0.6667.
    expect(nyItemizedDeduction(133333, a, SINGLE, P26)).toBeCloseTo(40000 - 10000 * 0.6667, 6)
  })
})

// ---------------------------------------------------------------------------
// 5. California — Schedule CA (540), line 29 worksheet.
// ---------------------------------------------------------------------------
describe('caItemizedDeduction', () => {
  const a = amounts(30000, 15000, 5000) // total 50,000

  it('allows the full total at or below the threshold', () => {
    expect(caItemizedDeduction(200000, a, SINGLE, P26)).toBe(50000)
    expect(caItemizedDeduction(252203, a, SINGLE, P26)).toBe(50000)
    expect(caItemizedDeduction(504411, a, MFJ, P26)).toBe(50000)
  })

  it('cuts 6% of the income above the threshold', () => {
    expect(caItemizedDeduction(352203, a, SINGLE, P26)).toBeCloseTo(50000 - 6000, 6)
    expect(caItemizedDeduction(604411, a, MFJ, P26)).toBeCloseTo(50000 - 6000, 6)
    expect(caItemizedDeduction(360778, a, SINGLE, P27)).toBeCloseTo(50000 - 6000, 6)
  })

  it('never cuts more than 80% of the deductions', () => {
    // 6% of the excess passes 40,000 once income is 666,666.67 above the threshold.
    expect(caItemizedDeduction(252203 + 666666, a, SINGLE, P26)).toBeCloseTo(
      50000 - 39999.96,
      6,
    )
    expect(caItemizedDeduction(252203 + 666667, a, SINGLE, P26)).toBeCloseTo(10000, 6)
    expect(caItemizedDeduction(5_000_000, a, SINGLE, P26)).toBeCloseTo(10000, 6)
  })
})

// ---------------------------------------------------------------------------
// 6. Off by default — the workbook's standard-deduction model is untouched.
// ---------------------------------------------------------------------------
describe('with itemizing off', () => {
  it('still produces the workbook golden values, whatever amounts are sitting in the fields', () => {
    const r = calculate(
      { ...DEFAULT_INPUTS, mortgageInterest: 40000, propertyTax: 20000, charitable: 9000 },
      DEFAULT_RATES_2026,
    )
    expect(r.nyc.cashTakeHome).toBeCloseTo(98972.22, 2)
    expect(r.seattle.cashTakeHome).toBeCloseTo(110172, 2)
    expect(r.sfBay.cashTakeHome).toBeCloseTo(100013.4, 2)
  })

  it('reports the standard deduction on every return and no saving', () => {
    const r = calculate(DEFAULT_INPUTS, DEFAULT_RATES_2026)
    for (const key of KEYS) {
      expect(r[key].deductions.itemizing).toBe(false)
      expect(r[key].deductions.federal).toEqual({
        standard: 16100,
        itemized: 0,
        used: 'standard',
        amount: 16100,
        saltPaid: 0,
        saltCap: 0,
        saltAllowed: 0,
        charitableAllowed: 0,
        highIncomeReduction: 0,
      })
      expect(r[key].taxSavedByItemizing).toBe(0)
    }
    expect(r.nyc.deductions.state).toEqual({
      standard: 8000,
      itemized: 0,
      used: 'standard',
      amount: 8000,
    })
    expect(r.sfBay.deductions.state?.amount).toBe(5706)
    expect(r.seattle.deductions.state).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// 7. A worked example checked by hand: $180k Single, 2026, default
//    contributions, $18,000 mortgage interest, $9,000 property tax, $3,000 gifts.
// ---------------------------------------------------------------------------
describe('worked example — $180k Single, 2026, homeowner', () => {
  const r = calculate(
    mk(180000, 0, 0, false, [24500, 4400, 0, 0, 0, 0], [18000, 9000, 3000, 0]),
    DEFAULT_RATES_2026,
  )
  // AGI = 180,000 − 28,900 = 151,100.

  it('New York: 30,000 of deductions cut by 25% to 22,500', () => {
    expect(r.nyc.deductions.state).toEqual({
      standard: 8000,
      itemized: 22500,
      used: 'itemized',
      amount: 22500,
    })
    // NY taxable 128,600: 331.50 + 140.80 + 113.30 + 3,604.50 + 5.9% × 47,950
    expect(r.nyc.taxes.stateIncome).toBeCloseTo(7019.15, 6)
    // NYC: 369.36 + 489.06 + 954.75 + 3.876% × 78,600
    expect(r.nyc.taxes.cityLocal).toBeCloseTo(4859.706, 6)
  })

  it('NYC federal: SALT 21,278.86 + interest 18,000 + gifts above the 755.50 floor', () => {
    const f = r.nyc.deductions.federal
    expect(f.saltPaid).toBeCloseTo(7019.15 + 4859.706 + 400 + 9000, 6)
    expect(f.saltAllowed).toBeCloseTo(21278.856, 6)
    expect(f.charitableAllowed).toBeCloseTo(3000 - 755.5, 6)
    expect(f.itemized).toBeCloseTo(41523.356, 6)
    expect(f.used).toBe('itemized')
    // Federal taxable 109,576.644: 17,966 through the 22% bracket + 24% × 3,876.644
    expect(r.nyc.taxes.federalIncome).toBeCloseTo(17966 + 0.24 * 3876.644, 6)
  })

  it('Seattle federal: only WA paid-leave premiums and property tax in SALT', () => {
    const f = r.seattle.deductions.federal
    expect(f.saltPaid).toBeCloseTo(0.00807 * 180000 + 9000, 6)
    expect(f.itemized).toBeCloseTo(1452.6 + 9000 + 18000 + 2244.5, 6)
    expect(r.seattle.deductions.state).toBeNull()
  })

  it('California: the full 30,000 (income is under the limitation threshold)', () => {
    expect(r.sfBay.deductions.state).toEqual({
      standard: 5706,
      itemized: 30000,
      used: 'itemized',
      amount: 30000,
    })
  })

  it('saves the amounts the oracle gives', () => {
    expect(r.nyc.taxSavedByItemizing).toBeCloseTo(7519.13, 2)
    expect(r.seattle.taxSavedByItemizing).toBeCloseTo(3503.3, 2)
    expect(r.sfBay.taxSavedByItemizing).toBeCloseTo(7909.03, 2)
  })
})

// ---------------------------------------------------------------------------
// 8. Cross-validation against an independent oracle that implements the forms'
//    worksheets line by line with a different bracket algorithm.
// ---------------------------------------------------------------------------
interface Expected {
  taxes: number
  cash: number
  fedUsed: 'standard' | 'itemized'
  fedDeduction: number
  state: { used: 'standard' | 'itemized'; amount: number } | null
  saved: number
}
interface Scenario {
  name: string
  year: TaxYear
  input: Inputs
  nyc: Expected
  seattle: Expected
  sf: Expected
}

// prettier-ignore
const SCENARIOS: Scenario[] = [
  {
    name: '2026 · $180k Single, mortgage $18k, property tax $9k, gifts $3k',
    year: 2026,
    input: mk(180000, 0, 0, false, [24500, 4400, 0, 0, 0, 0], [18000, 9000, 3000, 0]),
    nyc: { taxes: 44608.65, cash: 106491.35, fedUsed: 'itemized', fedDeduction: 41523.36, state: { used: 'itemized', amount: 22500.0 }, saved: 7519.13 },
    seattle: { taxes: 37424.7, cash: 113675.3, fedUsed: 'itemized', fedDeduction: 30697.1, state: null, saved: 3503.3 },
    sf: { taxes: 43177.58, cash: 107922.42, fedUsed: 'itemized', fedDeduction: 39640.36, state: { used: 'itemized', amount: 30000 }, saved: 7909.03 },
  },
  {
    name: '2026 · $180k Single, itemizing on but nothing entered',
    year: 2026,
    input: mk(180000, 0, 0, false, [24500, 4400, 0, 0, 0, 0], [0, 0, 0, 0]),
    nyc: { taxes: 52127.78, cash: 98972.22, fedUsed: 'standard', fedDeduction: 16100, state: { used: 'standard', amount: 8000 }, saved: 0.0 },
    seattle: { taxes: 40928.0, cash: 110172.0, fedUsed: 'standard', fedDeduction: 16100, state: null, saved: 0.0 },
    sf: { taxes: 51086.6, cash: 100013.4, fedUsed: 'standard', fedDeduction: 16100, state: { used: 'standard', amount: 5706 }, saved: 0.0 },
  },
  {
    name: '2026 · $60k Single, $2,500 of gifts only',
    year: 2026,
    input: mk(60000, 0, 0, false, [0, 0, 0, 0, 0, 0], [0, 0, 2500, 0]),
    nyc: { taxes: 14256.49, cash: 45743.51, fedUsed: 'standard', fedDeduction: 17100, state: { used: 'standard', amount: 8000 }, saved: 120.0 },
    seattle: { taxes: 10322.2, cash: 49677.8, fedUsed: 'standard', fedDeduction: 17100, state: null, saved: 120.0 },
    sf: { taxes: 11947.2, cash: 48052.8, fedUsed: 'standard', fedDeduction: 17100, state: { used: 'standard', amount: 5706 }, saved: 120.0 },
  },
  {
    name: '2027 · $500k Single, large deductions',
    year: 2027,
    input: mk(500000, 0, 0, false, [25500, 4500, 0, 0, 0, 3000], [30000, 25000, 20000, 5000]),
    nyc: { taxes: 161340.55, cash: 305659.45, fedUsed: 'itemized', fedDeduction: 93469.0, state: { used: 'itemized', amount: 60000.0 }, saved: 32481.67 },
    seattle: { taxes: 129680.56, cash: 337319.44, fedUsed: 'itemized', fedDeduction: 79296.47, state: null, saved: 21943.77 },
    sf: { taxes: 161106.12, cash: 305893.88, fedUsed: 'itemized', fedDeduction: 93469.0, state: { used: 'itemized', amount: 67626.68 }, saved: 33308.73 },
  },
  {
    name: '2027 · $600k + $200k RSUs Single (SALT floor, top-bracket trim, NY 50%)',
    year: 2027,
    input: mk(600000, 0, 200000, false, [25500, 4500, 0, 0, 0, 0], [40000, 30000, 50000, 0]),
    nyc: { taxes: 308244.98, cash: 461755.02, fedUsed: 'itemized', fedDeduction: 90952.7, state: { used: 'itemized', amount: 60000.0 }, saved: 33088.02 },
    seattle: { taxes: 240864.82, cash: 529135.18, fedUsed: 'itemized', fedDeduction: 90952.7, state: null, saved: 27510.5 },
    sf: { taxes: 310913.57, cash: 459086.43, fedUsed: 'itemized', fedDeduction: 90952.7, state: { used: 'itemized', amount: 89446.68 }, saved: 36955.14 },
  },
  {
    name: '2026 · $1.5M Single (NY keeps half of gifts only)',
    year: 2026,
    input: mk(1500000, 0, 0, false, [24500, 4400, 0, 0, 0, 0], [45000, 40000, 100000, 10000]),
    nyc: { taxes: 649581.48, cash: 821518.52, fedUsed: 'itemized', fedDeduction: 149123.18, state: { used: 'itemized', amount: 50000.0 }, saved: 54899.5 },
    seattle: { taxes: 500063.19, cash: 971036.81, fedUsed: 'itemized', fedDeduction: 149123.18, state: null, saved: 49218.58 },
    sf: { taxes: 657108.0, cash: 813992.0, fedUsed: 'itemized', fedDeduction: 149123.18, state: { used: 'itemized', amount: 121866.18 }, saved: 63506.28 },
  },
  {
    name: '2027 · $260k MFJ, family contributions (NY phase-in at 29%)',
    year: 2027,
    input: mk(260000, 0, 0, true, [25500, 9000, 3500, 7500, 0, 0], [22000, 12000, 6000, 0]),
    nyc: { taxes: 55788.18, cash: 158711.82, fedUsed: 'itemized', fedDeduction: 55179.59, state: { used: 'itemized', amount: 37100.0 }, saved: 6872.31 },
    seattle: { taxes: 45892.1, cash: 168607.9, fedUsed: 'itemized', fedDeduction: 40558.97, state: null, saved: 1618.97 },
    sf: { taxes: 53270.75, cash: 161229.25, fedUsed: 'itemized', fedDeduction: 51952.12, state: { used: 'itemized', amount: 40000 }, saved: 6748.07 },
  },
  {
    name: '2026 · $490k + $30k bonus MFJ (NY second tier, SALT phase-down, CA limit)',
    year: 2026,
    input: mk(490000, 30000, 0, true, [0, 0, 0, 0, 0, 0], [35000, 28000, 15000, 2000]),
    nyc: { taxes: 160659.94, cash: 359340.06, fedUsed: 'itemized', fedDeduction: 85300.0, state: { used: 'itemized', amount: 42000.0 }, saved: 19775.4 },
    seattle: { taxes: 119981.46, cash: 400018.54, fedUsed: 'itemized', fedDeduction: 78888.92, state: null, saved: 14940.45 },
    sf: { taxes: 153960.71, cash: 366039.29, fedUsed: 'itemized', fedDeduction: 85300.0, state: { used: 'itemized', amount: 79064.66 }, saved: 23283.7 },
  },
  {
    name: '2026 · $12M Single (NY keeps a quarter of gifts)',
    year: 2026,
    input: mk(12000000, 0, 0, false, [24500, 0, 0, 0, 0, 0], [45000, 90000, 800000, 0]),
    nyc: { taxes: 6004522.47, cash: 5970977.53, fedUsed: 'itemized', fedDeduction: 752142.91, state: { used: 'itemized', amount: 200000.0 }, saved: 299553.79 },
    seattle: { taxes: 4471327.29, cash: 7504172.71, fedUsed: 'itemized', fedDeduction: 752142.91, state: null, saved: 272335.88 },
    sf: { taxes: 5981974.57, cash: 5993525.43, fedUsed: 'itemized', fedDeduction: 752142.91, state: { used: 'itemized', amount: 231602.18 }, saved: 300121.11 },
  },
  {
    name: '2027 · $90k Single renter with $9k of gifts (standard federally, itemized in NY and CA)',
    year: 2027,
    input: mk(90000, 0, 0, false, [5000, 0, 0, 0, 0, 0], [0, 0, 9000, 0]),
    nyc: { taxes: 23345.23, cash: 61654.77, fedUsed: 'standard', fedDeduction: 17600, state: { used: 'itemized', amount: 9000 }, saved: 311.76 },
    seattle: { taxes: 17540.06, cash: 67459.94, fedUsed: 'standard', fedDeduction: 17600, state: null, saved: 220.0 },
    sf: { taxes: 20742.06, cash: 64257.94, fedUsed: 'standard', fedDeduction: 17600, state: { used: 'itemized', amount: 9000 }, saved: 508.3 },
  },
]

// The oracle rounds to cents, so agreement means within half a cent.
const near = (actual: number, expected: number) =>
  expect(Math.abs(actual - expected)).toBeLessThan(0.0051)

describe.each(SCENARIOS)('itemized cross-validation — $name', (s) => {
  const r = calculate(s.input, TAX_YEAR_INFO[s.year].rates)

  it.each([
    ['nyc', 'nyc'],
    ['seattle', 'seattle'],
    ['sfBay', 'sf'],
  ] as const)('%s', (engineKey, oracleKey) => {
    const got = r[engineKey]
    const want = s[oracleKey]
    near(got.taxes.subtotal, want.taxes)
    near(got.cashTakeHome, want.cash)
    expect(got.deductions.federal.used).toBe(want.fedUsed)
    near(got.deductions.federal.amount, want.fedDeduction)
    if (want.state === null) {
      expect(got.deductions.state).toBeNull()
    } else {
      expect(got.deductions.state?.used).toBe(want.state.used)
      near(got.deductions.state!.amount, want.state.amount)
    }
    near(got.taxSavedByItemizing, want.saved)
  })
})

// ---------------------------------------------------------------------------
// 9. Properties that must hold for any inputs, in both years.
// ---------------------------------------------------------------------------
const GRID: Inputs[] = []
for (const salary of [30000, 95000, 180000, 240000, 510000, 900000, 3_000_000]) {
  for (const item of [
    [0, 0, 0, 0],
    [0, 0, 4000, 0],
    [12000, 6000, 1000, 0],
    [30000, 22000, 15000, 4000],
    [60000, 70000, 200000, 25000],
  ]) {
    for (const mfj of [false, true]) {
      GRID.push(mk(salary, 0, 0, mfj, [20000, 4000, 0, 0, 0, 0], item))
      GRID.push(mk(salary, salary / 10, salary / 5, mfj, [0, 0, 0, 0, 0, 0], item))
    }
  }
}

const each = (fn: (r: CalcResults, input: Inputs, year: TaxYear) => void) => {
  for (const year of TAX_YEARS) {
    for (const input of GRID) fn(calculate(input, TAX_YEAR_INFO[year].rates), input, year)
  }
}

describe('itemizing invariants (140 input combinations × 2 years)', () => {
  it('never costs more than the standard deduction would', () => {
    each((r, input, year) => {
      const standard = calculate({ ...input, itemize: false }, TAX_YEAR_INFO[year].rates)
      for (const key of KEYS) {
        expect(r[key].taxes.subtotal).toBeLessThanOrEqual(standard[key].taxes.subtotal + 1e-9)
        expect(r[key].taxSavedByItemizing).toBeGreaterThanOrEqual(-1e-9)
        expect(r[key].taxSavedByItemizing).toBeCloseTo(
          standard[key].taxes.subtotal - r[key].taxes.subtotal,
          6,
        )
      }
    })
  })

  it('each return uses the larger of its two deductions', () => {
    each((r) => {
      for (const key of KEYS) {
        const f = r[key].deductions.federal
        expect(f.amount).toBe(Math.max(f.standard, f.itemized))
        expect(f.used).toBe(f.itemized > f.standard ? 'itemized' : 'standard')
        const s = r[key].deductions.state
        if (s) {
          expect(s.amount).toBe(Math.max(s.standard, s.itemized))
          expect(s.used).toBe(s.itemized > s.standard ? 'itemized' : 'standard')
        }
      }
    })
  })

  it('SALT allowed never exceeds the cap or what was paid, and the cap stays within its range', () => {
    each((r, _input, year) => {
      const p = TAX_YEAR_INFO[year].rates.params
      for (const key of KEYS) {
        const f = r[key].deductions.federal
        expect(f.saltAllowed).toBeLessThanOrEqual(f.saltCap)
        expect(f.saltAllowed).toBeLessThanOrEqual(f.saltPaid)
        expect(f.saltCap).toBeGreaterThanOrEqual(10000)
        expect(f.saltCap).toBeLessThanOrEqual(p.saltCap)
      }
    })
  })

  it('payroll taxes do not depend on itemizing', () => {
    each((r, input, year) => {
      const standard = calculate({ ...input, itemize: false }, TAX_YEAR_INFO[year].rates)
      for (const key of KEYS) {
        for (const tax of ['fica', 'caSdi', 'waCares', 'waPfml', 'nyPfl'] as const) {
          expect(r[key].taxes[tax]).toBe(standard[key].taxes[tax])
        }
      }
    })
  })

  it('more deductions never raise the tax', () => {
    for (const year of TAX_YEARS) {
      const rates = TAX_YEAR_INFO[year].rates
      for (const salary of [120000, 400000, 1_200_000]) {
        let prev = calculate(mk(salary, 0, 0, false, [0, 0, 0, 0, 0, 0], [0, 0, 0, 0]), rates)
        for (let step = 1; step <= 12; step++) {
          const next = calculate(
            mk(
              salary,
              0,
              0,
              false,
              [0, 0, 0, 0, 0, 0],
              [step * 4000, step * 2500, step * 3000, 0],
            ),
            rates,
          )
          for (const key of KEYS) {
            expect(next[key].taxes.subtotal).toBeLessThanOrEqual(
              prev[key].taxes.subtotal + 1e-9,
            )
          }
          prev = next
        }
      }
    }
  })

  it('Washington has no state deduction; New York and California always report one', () => {
    each((r) => {
      expect(r.seattle.deductions.state).toBeNull()
      expect(r.nyc.deductions.state).not.toBeNull()
      expect(r.sfBay.deductions.state).not.toBeNull()
      expect(r.seattle.taxes.stateIncome).toBe(0)
    })
  })
})

// ---------------------------------------------------------------------------
// 10. Interactions worth pinning down.
// ---------------------------------------------------------------------------
describe('itemizing interactions', () => {
  it('the federal deduction differs by location because state taxes differ', () => {
    const r = calculate(
      mk(250000, 0, 0, false, [0, 0, 0, 0, 0, 0], [20000, 5000, 0, 0]),
      DEFAULT_RATES_2026,
    )
    expect(r.nyc.deductions.federal.saltPaid).toBeGreaterThan(
      r.sfBay.deductions.federal.saltPaid,
    )
    expect(r.sfBay.deductions.federal.saltPaid).toBeGreaterThan(
      r.seattle.deductions.federal.saltPaid,
    )
    expect(r.nyc.taxes.federalIncome).toBeLessThan(r.seattle.taxes.federalIncome)
  })

  it('a high earner itemizes on SALT alone once the switch is on', () => {
    // $500k in NYC pays far more than $40,400 of state and city income tax.
    const r = calculate(
      mk(500000, 0, 0, false, [0, 0, 0, 0, 0, 0], [0, 0, 0, 0]),
      DEFAULT_RATES_2026,
    )
    expect(r.nyc.deductions.federal.used).toBe('itemized')
    expect(r.nyc.deductions.federal.amount).toBe(40400)
    expect(r.nyc.taxSavedByItemizing).toBeCloseTo(0.35 * (40400 - 16100), 6)
    // Washington has almost nothing to deduct, so the standard deduction stays.
    expect(r.seattle.deductions.federal.used).toBe('standard')
    expect(r.seattle.taxSavedByItemizing).toBe(0)
  })

  it('California SDI counts toward the federal SALT deduction but not California’s own', () => {
    const r = calculate(
      mk(200000, 0, 0, false, [0, 0, 0, 0, 0, 0], [10000, 4000, 0, 0]),
      DEFAULT_RATES_2026,
    )
    expect(r.sfBay.deductions.federal.saltPaid).toBeCloseTo(
      r.sfBay.taxes.stateIncome + r.sfBay.taxes.caSdi + 4000,
      6,
    )
    expect(r.sfBay.deductions.state?.itemized).toBe(14000)
  })

  it('pre-tax contributions lower AGI and so the charitable floor', () => {
    const without = calculate(
      mk(200000, 0, 0, false, [0, 0, 0, 0, 0, 0], [30000, 0, 5000, 0]),
      DEFAULT_RATES_2026,
    )
    const withK = calculate(
      mk(200000, 0, 0, false, [20000, 0, 0, 0, 0, 0], [30000, 0, 5000, 0]),
      DEFAULT_RATES_2026,
    )
    expect(without.seattle.deductions.federal.charitableAllowed).toBe(4000) // 5,000 − 0.5% × 200,000
    expect(withK.seattle.deductions.federal.charitableAllowed).toBe(4100) // 5,000 − 0.5% × 180,000
  })

  it('the "tax saved by contributions" memo is measured with itemizing still on', () => {
    const input = mk(180000, 0, 0, false, [24500, 4400, 0, 0, 0, 0], [18000, 9000, 3000, 0])
    const r = calculate(input, DEFAULT_RATES_2026)
    const noContrib = calculate({ ...input, contrib401k: 0, hsa: 0 }, DEFAULT_RATES_2026)
    for (const key of KEYS) {
      expect(r[key].taxesIfZeroContrib).toBeCloseTo(noContrib[key].taxes.subtotal, 6)
    }
  })

  it('bonus and RSU figures still add up when itemizing', () => {
    const r = calculate(
      mk(180000, 20000, 60000, false, [24500, 4400, 0, 0, 0, 0], [18000, 9000, 3000, 0]),
      DEFAULT_RATES_2026,
    )
    for (const key of KEYS) {
      expect(r[key].regularCashTakeHome + r[key].supplemental.net).toBeCloseTo(
        r[key].cashTakeHome,
        6,
      )
      expect(r[key].supplemental.tax).toBeGreaterThan(0)
    }
  })

  it('respects an edited SALT cap', () => {
    const rates = structuredClone(DEFAULT_RATES_2026)
    rates.params.saltCap = 10000
    const r = calculate(
      mk(300000, 0, 0, false, [0, 0, 0, 0, 0, 0], [25000, 15000, 0, 0]),
      rates,
    )
    expect(r.nyc.deductions.federal.saltAllowed).toBe(10000)
    expect(r.nyc.deductions.federal.itemized).toBe(35000)
  })
})
