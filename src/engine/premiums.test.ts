import { describe, it, expect } from 'vitest'
import { annualPremiums, calculate } from './calc'
import {
  DEFAULT_INPUTS,
  DEFAULT_RATES_2026,
  DEFAULT_RATES_2027,
  NO_ITEMIZED,
  NO_MATCH,
  NO_PREMIUMS,
  NO_RSU_SCHEDULE,
} from './defaultRates'
import {
  DEFAULT_PAY_PERIODS,
  PAY_FREQUENCIES,
  isPayPeriods,
  type PayPeriods,
} from './payPeriods'
import type { Inputs, LocationKey, RateTables } from './types'

// Insurance premiums and the pay schedule. Premiums are typed per paycheck,
// multiplied up to a year, taken out before tax and out of take-home.
//
// Two independent checks: a hand-worked example, and the fact that for tax
// purposes a pre-tax premium must behave exactly like the "other pre-tax"
// amount, whose arithmetic is already proven against the source workbook.

const KEYS: LocationKey[] = ['nyc', 'seattle', 'sfBay']
const YEARS: [number, RateTables][] = [
  [2026, DEFAULT_RATES_2026],
  [2027, DEFAULT_RATES_2027],
]

/** A plain salary with nothing else going on. */
const plain = (grossSalary: number, more: Partial<Inputs> = {}): Inputs => ({
  ...NO_ITEMIZED,
  ...NO_MATCH,
  ...NO_PREMIUMS,
  ...NO_RSU_SCHEDULE,
  grossSalary,
  bonus: 0,
  rsuVest: 0,
  filingStatus: 'Single',
  contrib401k: 0,
  hsa: 0,
  healthFsa: 0,
  dependentCareFsa: 0,
  traditionalIra: 0,
  otherPreTax: 0,
  ...more,
})

// The example plan used throughout: $45.00 + $9.50 + $3.50 = $58.00 a paycheck.
const PLAN = { medicalPremium: 45, dentalPremium: 9.5, visionPremium: 3.5 }

describe('pay schedules', () => {
  it('offers monthly, twice a month, every two weeks and weekly', () => {
    expect(PAY_FREQUENCIES.map((f) => f.periods)).toEqual([12, 24, 26, 52])
    expect(DEFAULT_PAY_PERIODS).toBe(26)
    expect(DEFAULT_INPUTS.payPeriods).toBe(26)
  })

  it('recognises only those four', () => {
    for (const n of [12, 24, 26, 52]) expect(isPayPeriods(n)).toBe(true)
    for (const n of [0, 1, 13, 25, 27, 365, -26, 26.5, NaN, '26', null, undefined]) {
      expect(isPayPeriods(n)).toBe(false)
    }
  })
})

describe('annualPremiums', () => {
  it.each([
    [12, 540, 114, 42, 696],
    [24, 1080, 228, 84, 1392],
    [26, 1170, 247, 91, 1508],
    [52, 2340, 494, 182, 3016],
  ] as [PayPeriods, number, number, number, number][])(
    '%d paychecks a year',
    (payPeriods, medical, dental, vision, subtotal) => {
      const p = annualPremiums({ ...PLAN, payPeriods })
      expect(p.medical).toBeCloseTo(medical, 9)
      expect(p.dental).toBeCloseTo(dental, 9)
      expect(p.vision).toBeCloseTo(vision, 9)
      expect(p.subtotal).toBeCloseTo(subtotal, 9)
      expect(p.perPaycheck).toBeCloseTo(58, 9)
      expect(p.payPeriods).toBe(payPeriods)
    },
  )

  it('is all zeros when nothing is entered', () => {
    expect(annualPremiums(NO_PREMIUMS)).toEqual({
      medical: 0,
      dental: 0,
      vision: 0,
      subtotal: 0,
      perPaycheck: 0,
      payPeriods: 26,
    })
  })

  it('keeps cents', () => {
    const p = annualPremiums({
      payPeriods: 26,
      medicalPremium: 31.27,
      dentalPremium: 0,
      visionPremium: 0,
    })
    expect(p.medical).toBeCloseTo(813.02, 9)
  })
})

describe('premiums — hand-worked example (2026, Seattle, Single, $100,000)', () => {
  // $58.00 a paycheck × 26 = $1,508 a year, taken out before tax.
  //   Federal: taxable income falls from $83,900 to $82,392 (standard deduction
  //   $16,100), all inside the 22% bracket ($50,400–$105,700) → 22% × 1,508 = $331.76
  //   FICA: 7.65% × 1,508 = $115.362 (under the Social Security wage base)
  //   Washington has no income tax; WA Cares and Paid Leave are on gross pay.
  //   Tax saved = $447.122, so take-home falls by 1,508 − 447.122 = $1,060.878.
  const rates = DEFAULT_RATES_2026
  const without = calculate(plain(100000), rates).seattle
  const withPlan = calculate(plain(100000, PLAN), rates).seattle

  it('the example really does sit inside the 22% bracket', () => {
    expect(rates.params.fedStdDeduction.single).toBe(16100)
    expect(rates.federal[2]).toMatchObject({ singleThreshold: 50400, rate: 0.22 })
    expect(rates.federal[3].singleThreshold).toBeGreaterThan(83900)
  })

  it('reports the yearly premiums', () => {
    expect(withPlan.premiums).toEqual({
      medical: 1170,
      dental: 247,
      vision: 91,
      subtotal: 1508,
      perPaycheck: 58,
      payPeriods: 26,
    })
  })

  it('lowers federal income tax by 22% of the premiums', () => {
    expect(without.taxes.federalIncome - withPlan.taxes.federalIncome).toBeCloseTo(331.76, 6)
  })

  it('lowers FICA by 7.65% of the premiums', () => {
    expect(without.taxes.fica - withPlan.taxes.fica).toBeCloseTo(115.362, 6)
  })

  it('leaves the Washington payroll charges alone', () => {
    expect(withPlan.taxes.waCares).toBe(without.taxes.waCares)
    expect(withPlan.taxes.waPfml).toBe(without.taxes.waPfml)
  })

  it('reports the tax saved', () => {
    expect(withPlan.taxSavedByPremiums).toBeCloseTo(447.122, 6)
    expect(without.taxSavedByPremiums).toBe(0)
  })

  it('take-home falls by the premiums less the tax saved', () => {
    expect(without.cashTakeHome - withPlan.cashTakeHome).toBeCloseTo(1060.878, 6)
  })

  it('premiums are spent, not kept: value retained falls with take-home', () => {
    expect(withPlan.contributions.subtotal).toBe(0)
    expect(withPlan.totalValueRetained).toBeCloseTo(withPlan.cashTakeHome, 9)
  })

  it('a weekly schedule at the same per-check premium costs twice as much', () => {
    const weekly = calculate(plain(100000, { ...PLAN, payPeriods: 52 }), rates).seattle
    expect(weekly.premiums.subtotal).toBe(3016)
    // Still inside the 22% bracket: 83,900 − 3,016 = 80,884.
    expect(weekly.taxSavedByPremiums).toBeCloseTo(2 * 447.122, 6)
  })
})

describe('premiums — same tax treatment as "other pre-tax"', () => {
  const scenarios: Partial<Inputs>[] = [
    {},
    { contrib401k: 24500, hsa: 4400 },
    { contrib401k: 10000, healthFsa: 2000, otherPreTax: 1200 },
    { bonus: 20000, rsuVest: 40000, contrib401k: 15000 },
    { filingStatus: 'Married Filing Jointly', contrib401k: 24500, dependentCareFsa: 5000 },
    { itemize: true, mortgageInterest: 18000, propertyTax: 9000, charitable: 3000 },
  ]
  const salaries = [30000, 85000, 125000, 180000, 260000, 600000]
  const plans: [PayPeriods, number, number, number][] = [
    [12, 310, 22, 9],
    [24, 120.5, 14.25, 6],
    [26, 45, 9.5, 3.5],
    [26, 31.27, 7.4, 2.95],
    [52, 60, 0, 2.75],
  ]

  it.each(YEARS)('%d: taxes match the proven path in every location', (_year, rates) => {
    for (const salary of salaries) {
      for (const extra of scenarios) {
        for (const [payPeriods, medicalPremium, dentalPremium, visionPremium] of plans) {
          const base = plain(salary, extra)
          const yearly = (medicalPremium + dentalPremium + visionPremium) * payPeriods
          const viaPremiums = calculate(
            { ...base, payPeriods, medicalPremium, dentalPremium, visionPremium },
            rates,
          )
          const viaOther = calculate(
            { ...base, otherPreTax: base.otherPreTax + yearly },
            rates,
          )
          for (const key of KEYS) {
            const a = viaPremiums[key]
            const b = viaOther[key]
            for (const tax of Object.keys(a.taxes) as (keyof typeof a.taxes)[]) {
              expect(a.taxes[tax]).toBeCloseTo(b.taxes[tax], 6)
            }
            // Same money leaves the paycheck either way…
            expect(a.cashTakeHome).toBeCloseTo(b.cashTakeHome, 6)
            expect(a.regularCashTakeHome).toBeCloseTo(b.regularCashTakeHome, 6)
            expect(a.supplemental.tax).toBeCloseTo(b.supplemental.tax, 6)
            // …but a premium is not counted as money kept in an account.
            expect(a.contributions.subtotal).toBeCloseTo(b.contributions.subtotal - yearly, 6)
            expect(a.contributions.otherPreTax).toBe(base.otherPreTax)
            expect(a.totalValueRetained).toBeCloseTo(b.totalValueRetained - yearly, 6)
            expect(a.premiums.subtotal).toBeCloseTo(yearly, 6)
          }
        }
      }
    }
  })
})

describe('premiums — invariants', () => {
  const grid: Inputs[] = []
  for (const salary of [0, 20000, 60000, 125000, 200000, 450000]) {
    for (const [payPeriods, m, d, v] of [
      [12, 0, 0, 0],
      [26, 45, 9.5, 3.5],
      [24, 200, 30, 10],
      [52, 15, 0, 0],
    ] as [PayPeriods, number, number, number][]) {
      for (const extra of [
        {},
        { contrib401k: 12000, hsa: 2000 },
        { bonus: 15000 },
        { filingStatus: 'Married Filing Jointly' as const, contrib401k: 5000 },
      ]) {
        grid.push(
          plain(salary, {
            ...extra,
            payPeriods,
            medicalPremium: m,
            dentalPremium: d,
            visionPremium: v,
          }),
        )
      }
    }
  }

  it.each(YEARS)('%d: every dollar of gross is accounted for', (_year, rates) => {
    for (const inputs of grid) {
      const results = calculate(inputs, rates)
      for (const key of KEYS) {
        const r = results[key]
        expect(
          r.taxes.subtotal + r.contributions.subtotal + r.premiums.subtotal + r.cashTakeHome,
        ).toBeCloseTo(r.gross, 6)
        expect(r.totalValueRetained).toBeCloseTo(r.cashTakeHome + r.contributions.subtotal, 6)
        expect(r.regularCashTakeHome + r.supplemental.net).toBeCloseTo(r.cashTakeHome, 6)
      }
    }
  })

  it.each(YEARS)('%d: paying before tax never costs more tax', (_year, rates) => {
    for (const inputs of grid) {
      const results = calculate(inputs, rates)
      const bare = calculate({ ...inputs, ...NO_PREMIUMS }, rates)
      for (const key of KEYS) {
        const r = results[key]
        expect(r.taxSavedByPremiums).toBeGreaterThanOrEqual(-1e-9)
        expect(r.taxSavedByPremiums).toBeCloseTo(
          bare[key].taxes.subtotal - r.taxes.subtotal,
          6,
        )
        // The saving is never more than the premiums themselves.
        expect(r.taxSavedByPremiums).toBeLessThanOrEqual(r.premiums.subtotal + 1e-9)
        // Take-home never rises because of a premium.
        expect(r.cashTakeHome).toBeLessThanOrEqual(bare[key].cashTakeHome + 1e-9)
      }
    }
  })

  it.each(YEARS)(
    '%d: "tax saved by contributions" is measured with the premiums still paid',
    (_year, rates) => {
      for (const inputs of grid) {
        const results = calculate(inputs, rates)
        const noContrib = calculate(
          {
            ...inputs,
            contrib401k: 0,
            hsa: 0,
            healthFsa: 0,
            dependentCareFsa: 0,
            traditionalIra: 0,
            otherPreTax: 0,
          },
          rates,
        )
        for (const key of KEYS) {
          expect(results[key].taxesIfZeroContrib).toBeCloseTo(noContrib[key].taxes.subtotal, 6)
          expect(results[key].taxSavedByContrib).toBeCloseTo(
            noContrib[key].taxes.subtotal - results[key].taxes.subtotal,
            6,
          )
        }
      }
    },
  )

  it.each(YEARS)('%d: the three premiums are interchangeable for tax', (_year, rates) => {
    const a = calculate(plain(150000, { medicalPremium: 58 }), rates)
    const b = calculate(plain(150000, { dentalPremium: 58 }), rates)
    const c = calculate(plain(150000, { visionPremium: 58 }), rates)
    for (const key of KEYS) {
      expect(b[key].cashTakeHome).toBeCloseTo(a[key].cashTakeHome, 9)
      expect(c[key].cashTakeHome).toBeCloseTo(a[key].cashTakeHome, 9)
    }
  })
})

describe('premiums — what they do and do not reduce', () => {
  const rates = DEFAULT_RATES_2026
  const without = calculate(plain(150000), rates)
  const withPlan = calculate(plain(150000, PLAN), rates)

  it('California income tax falls (unlike with an HSA)', () => {
    expect(withPlan.sfBay.taxes.stateIncome).toBeLessThan(without.sfBay.taxes.stateIncome)
    const hsa = calculate(plain(150000, { hsa: 1508 }), rates)
    expect(hsa.sfBay.taxes.stateIncome).toBe(without.sfBay.taxes.stateIncome)
  })

  it('New York State and City income tax fall', () => {
    expect(withPlan.nyc.taxes.stateIncome).toBeLessThan(without.nyc.taxes.stateIncome)
    expect(withPlan.nyc.taxes.cityLocal).toBeLessThan(without.nyc.taxes.cityLocal)
  })

  it('FICA falls (unlike with a 401(k))', () => {
    expect(withPlan.seattle.taxes.fica).toBeLessThan(without.seattle.taxes.fica)
    const k = calculate(plain(150000, { contrib401k: 1508 }), rates)
    expect(k.seattle.taxes.fica).toBe(without.seattle.taxes.fica)
  })

  it('CA SDI, WA Cares, WA Paid Leave and NY Paid Family Leave are unchanged', () => {
    expect(withPlan.sfBay.taxes.caSdi).toBe(without.sfBay.taxes.caSdi)
    expect(withPlan.seattle.taxes.waCares).toBe(without.seattle.taxes.waCares)
    expect(withPlan.seattle.taxes.waPfml).toBe(without.seattle.taxes.waPfml)
    expect(withPlan.nyc.taxes.nyPfl).toBe(without.nyc.taxes.nyPfl)
  })

  it('gross pay and contributions are unchanged', () => {
    for (const key of KEYS) {
      expect(withPlan[key].gross).toBe(without[key].gross)
      expect(withPlan[key].contributions).toEqual(without[key].contributions)
    }
  })
})

describe('premiums — the default model is untouched', () => {
  it.each(YEARS)('%d: no premiums means the same results on any schedule', (_year, rates) => {
    const base = calculate(DEFAULT_INPUTS, rates)
    for (const { periods } of PAY_FREQUENCIES) {
      const other = calculate({ ...DEFAULT_INPUTS, payPeriods: periods }, rates)
      for (const key of KEYS) {
        expect(other[key].taxes).toEqual(base[key].taxes)
        expect(other[key].cashTakeHome).toBe(base[key].cashTakeHome)
        expect(other[key].taxSavedByPremiums).toBe(0)
        expect(other[key].premiums.subtotal).toBe(0)
      }
    }
  })

  it('the workbook golden case still lands to the cent', () => {
    const r = calculate(DEFAULT_INPUTS, DEFAULT_RATES_2026)
    expect(r.nyc.cashTakeHome).toBeCloseTo(98972.22, 2)
    expect(r.seattle.cashTakeHome).toBeCloseTo(110172, 2)
    expect(r.sfBay.cashTakeHome).toBeCloseTo(100013.4, 2)
  })
})
