import { describe, it, expect } from 'vitest'
import { calculate } from './calc'
import {
  DEFAULT_INPUTS,
  DEFAULT_RATES_2026,
  DEFAULT_RATES_2027,
  NO_ITEMIZED,
  NO_MATCH,
  NO_PREMIUMS,
  NO_RSU_SCHEDULE,
} from './defaultRates'
import { TAX_YEARS, TAX_YEAR_INFO, type TaxYear } from './taxYears'
import type { CalcResults, Inputs, LocationKey } from './types'

// Bonus and RSU income ("supplemental pay"): ordinary wages stacked on top of
// salary. These tests cover the totals, the split between salary and
// supplemental pay, and the flat-rate withholding estimate.

const R26 = DEFAULT_RATES_2026
const KEYS: LocationKey[] = ['nyc', 'seattle', 'sfBay']

const mk = (
  salary: number,
  bonus: number,
  rsuVest: number,
  mfj: boolean,
  [k, hsa, hfsa, dc, ira, other]: number[],
): Inputs => ({
  ...NO_ITEMIZED,
  ...NO_MATCH,
  ...NO_PREMIUMS,
  ...NO_RSU_SCHEDULE,
  grossSalary: salary,
  bonus,
  rsuVest,
  filingStatus: mfj ? 'Married Filing Jointly' : 'Single',
  contrib401k: k,
  hsa,
  healthFsa: hfsa,
  dependentCareFsa: dc,
  traditionalIra: ira,
  otherPreTax: other,
})

// ---------------------------------------------------------------------------
// 1. No supplemental pay → nothing changes.
// ---------------------------------------------------------------------------
describe('with no bonus or RSUs', () => {
  const r = calculate(DEFAULT_INPUTS, R26)

  it('still produces the workbook golden values', () => {
    expect(r.nyc.cashTakeHome).toBeCloseTo(98972.22, 2)
    expect(r.seattle.cashTakeHome).toBeCloseTo(110172, 2)
    expect(r.sfBay.cashTakeHome).toBeCloseTo(100013.4, 2)
  })

  it.each(KEYS)('%s: every supplemental figure is zero and all cash is regular pay', (key) => {
    expect(r[key].supplemental).toEqual({
      gross: 0,
      tax: 0,
      net: 0,
      effectiveRate: 0,
      withheld: 0,
      withholdingGap: 0,
    })
    expect(r[key].regularCashTakeHome).toBe(r[key].cashTakeHome)
    expect(r[key].income).toEqual({
      salary: 180000,
      bonus: 0,
      rsuVest: 0,
      supplemental: 0,
      total: 180000,
    })
    expect(r[key].gross).toBe(180000)
  })
})

// ---------------------------------------------------------------------------
// 2. A worked example checked by hand: $180k salary + $20k bonus, Single, 2026,
//    default contributions ($24,500 401(k), $4,400 HSA).
// ---------------------------------------------------------------------------
describe('worked example — $180k salary + $20k bonus, Single, 2026', () => {
  const r = calculate({ ...DEFAULT_INPUTS, bonus: 20000 }, R26)

  it('reports the income split', () => {
    expect(r.nyc.income).toEqual({
      salary: 180000,
      bonus: 20000,
      rsuVest: 0,
      supplemental: 20000,
      total: 200000,
    })
    expect(r.nyc.gross).toBe(200000)
  })

  it('NYC: the bonus adds $7,597 of tax', () => {
    // Federal: taxable 135,000 → 155,000, all inside the 24% bracket  = 4,800.00
    // FICA: wage 175,600 → 195,600; Social Security only up to 184,500
    //       6.2% × 8,900 + 1.45% × 20,000                             =   841.80
    // NY State: 143,100 → 163,100, all inside the 5.9% bracket        = 1,180.00
    // NYC: top 3.876% rate × 20,000                                   =   775.20
    // NY PFL: already at its $400 cap                                 =     0.00
    expect(r.nyc.supplemental.tax).toBeCloseTo(7597.0, 6)
    expect(r.nyc.supplemental.net).toBeCloseTo(12403.0, 6)
    expect(r.nyc.supplemental.effectiveRate).toBeCloseTo(0.37985, 9)
  })

  it('NYC: flat withholding takes more than the real tax, so $834.80 comes back', () => {
    // 22% + 11.7% + 4.25% of 20,000 = 7,590.00, plus the 841.80 of FICA.
    expect(r.nyc.supplemental.withheld).toBeCloseTo(8431.8, 6)
    expect(r.nyc.supplemental.withholdingGap).toBeCloseTo(-834.8, 6)
  })

  it('Seattle: 24% real vs 22% withheld leaves $400 owed', () => {
    // 4,800 + 841.80 + WA Cares 0.58% × 20,000 (116.00)
    // + WA PFML 0.807% × the 4,500 still under its 184,500 cap (36.315)
    expect(r.seattle.supplemental.tax).toBeCloseTo(5794.115, 6)
    expect(r.seattle.supplemental.withheld).toBeCloseTo(5394.115, 6)
    expect(r.seattle.supplemental.withholdingGap).toBeCloseTo(400, 6)
  })

  it('SF Bay: 9.3% state bracket vs 10.23% withheld; $214 owed overall', () => {
    // 4,800 + 841.80 + CA 9.3% × 20,000 (1,860.00) + SDI 1.3% × 20,000 (260.00)
    expect(r.sfBay.supplemental.tax).toBeCloseTo(7761.8, 6)
    expect(r.sfBay.supplemental.withheld).toBeCloseTo(4400 + 2046 + 841.8 + 260, 6)
    expect(r.sfBay.supplemental.withholdingGap).toBeCloseTo(214, 6)
  })

  it('regular pay is untouched by the bonus', () => {
    expect(r.nyc.regularCashTakeHome).toBeCloseTo(98972.22, 2)
    expect(r.seattle.regularCashTakeHome).toBeCloseTo(110172, 2)
    expect(r.sfBay.regularCashTakeHome).toBeCloseTo(100013.4, 2)
  })
})

// ---------------------------------------------------------------------------
// 3. Cross-validation against an independent oracle (different bracket
//    algorithm; 2027 federal and California tables parsed from the IRS and EDD
//    documents). Covers RSUs, both years, MFJ, the Social Security cap and
//    Additional Medicare being crossed by the supplemental pay, more than $1M of
//    supplemental pay (37% flat rate), and pay with no salary under it.
// ---------------------------------------------------------------------------
interface Expected {
  taxes: number
  cash: number
  regular: number
  suppTax: number
  suppNet: number
  withheld: number
  gap: number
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
    name: '2026 · $180k + $20k bonus, Single',
    year: 2026,
    input: mk(180000, 20000, 0, false, [24500, 4400, 0, 0, 0, 0]),
    nyc: { taxes: 59724.78, cash: 111375.22, regular: 98972.22, suppTax: 7597.0, suppNet: 12403.0, withheld: 8431.8, gap: -834.8 },
    seattle: { taxes: 46722.12, cash: 124377.89, regular: 110172.0, suppTax: 5794.12, suppNet: 14205.88, withheld: 5394.11, gap: 400.0 },
    sf: { taxes: 58848.4, cash: 112251.6, regular: 100013.4, suppTax: 7761.8, suppNet: 12238.2, withheld: 7547.8, gap: 214.0 },
  },
  {
    name: '2026 · $180k + $60k RSUs, Single',
    year: 2026,
    input: mk(180000, 0, 60000, false, [24500, 4400, 0, 0, 0, 0]),
    nyc: { taxes: 74135.58, cash: 136964.42, regular: 98972.22, suppTax: 22007.8, suppNet: 37992.2, withheld: 24512.2, gap: -2504.4 },
    seattle: { taxes: 57454.51, cash: 153645.48, regular: 110172.0, suppTax: 16526.51, suppNet: 43473.49, withheld: 15326.51, gap: 1200.0 },
    sf: { taxes: 73588.8, cash: 137511.2, regular: 100013.4, suppTax: 22502.2, suppNet: 37497.8, withheld: 21860.2, gap: 642.0 },
  },
  {
    name: '2026 · $60k + $5k bonus, Single, no contributions',
    year: 2026,
    input: mk(60000, 5000, 0, false, [0, 0, 0, 0, 0, 0]),
    nyc: { taxes: 15842.19, cash: 49157.81, regular: 45623.51, suppTax: 1465.7, suppNet: 3534.3, withheld: 2299.4, gap: -833.7 },
    seattle: { taxes: 11494.05, cash: 53505.95, regular: 49557.8, suppTax: 1051.85, suppNet: 3948.15, withheld: 1551.85, gap: -500.0 },
    sf: { taxes: 13483.26, cash: 51516.74, regular: 47932.8, suppTax: 1416.06, suppNet: 3583.94, withheld: 2059.0, gap: -642.94 },
  },
  {
    name: '2026 · $300k + $100k bonus + $1.2M RSUs, Single',
    year: 2026,
    input: mk(300000, 100000, 1200000, false, [24500, 4400, 0, 0, 0, 0]),
    nyc: { taxes: 757356.98, cash: 813743.02, regular: 170577.67, suppTax: 656834.65, suppNet: 643165.35, withheld: 568900.0, gap: 87934.65 },
    seattle: { taxes: 589211.77, cash: 981888.23, regular: 193229.48, suppTax: 511341.25, suppNet: 788658.75, withheld: 369090.0, gap: 142251.25 },
    sf: { taxes: 773564.27, cash: 797535.73, regular: 171083.2, suppTax: 673547.47, suppNet: 626452.53, withheld: 511440.0, gap: 162107.47 },
  },
  {
    name: '2027 · $180k + $20k bonus + $60k RSUs, Single',
    year: 2027,
    input: mk(180000, 20000, 60000, false, [25500, 4500, 0, 0, 0, 0]),
    nyc: { taxes: 81416.6, cash: 148583.4, regular: 98700.6, suppTax: 30117.2, suppNet: 49882.8, withheld: 33061.1, gap: -2943.9 },
    seattle: { taxes: 63247.32, cash: 166752.68, regular: 109628.13, suppTax: 22875.45, suppNet: 57124.55, withheld: 20869.45, gap: 2006.0 },
    sf: { taxes: 81167.21, cash: 148832.79, regular: 99699.89, suppTax: 30867.1, suppNet: 49132.9, withheld: 29605.1, gap: 1262.0 },
  },
  {
    name: '2027 · $250k + $50k bonus + $150k RSUs, Single',
    year: 2027,
    input: mk(250000, 50000, 150000, false, [25500, 4500, 0, 0, 0, 0]),
    nyc: { taxes: 171226.5, cash: 248773.5, regular: 142661.3, suppTax: 93887.8, suppNet: 106112.2, withheld: 80600.0, gap: 13287.8 },
    seattle: { taxes: 133779.82, cash: 286220.18, regular: 159851.68, suppTax: 73631.5, suppNet: 126368.5, withheld: 49860.0, gap: 23771.5 },
    sf: { taxes: 171272.62, cash: 248727.38, regular: 142943.79, suppTax: 94216.41, suppNet: 105783.59, withheld: 71960.0, gap: 22256.41 },
  },
  {
    name: '2027 · $260k + $40k bonus + $80k RSUs, MFJ',
    year: 2027,
    input: mk(260000, 40000, 80000, true, [25500, 9000, 3500, 7500, 0, 0]),
    nyc: { taxes: 105062.69, cash: 229437.31, regular: 151839.51, suppTax: 42402.2, suppNet: 77597.8, withheld: 48270.0, gap: -5867.8 },
    seattle: { taxes: 78998.07, cash: 255501.93, regular: 166988.93, suppTax: 31487.0, suppNet: 88513.0, withheld: 29826.0, gap: 1661.0 },
    sf: { taxes: 103649.82, cash: 230850.18, regular: 154481.18, suppTax: 43631.0, suppNet: 76369.0, withheld: 43086.0, gap: 545.0 },
  },
  {
    name: '2027 · no salary, $50k bonus, Single',
    year: 2027,
    input: mk(0, 50000, 0, false, [0, 0, 0, 0, 0, 0]),
    nyc: { taxes: 11371.65, cash: 38628.35, regular: 0.0, suppTax: 11371.65, suppNet: 38628.35, withheld: 23026.0, gap: -11654.35 },
    seattle: { taxes: 8291.2, cash: 41708.8, regular: 0.0, suppTax: 8291.2, suppNet: 41708.8, withheld: 15539.2, gap: -7248.0 },
    sf: { taxes: 9250.08, cash: 40749.92, regular: 0.0, suppTax: 9250.08, suppNet: 40749.92, withheld: 20640.0, gap: -11389.92 },
  },
]

// The oracle rounds to cents, so agreement means within half a cent.
const near = (actual: number, expected: number) =>
  expect(Math.abs(actual - expected)).toBeLessThan(0.0051)

describe.each(SCENARIOS)('bonus / RSU cross-validation — $name', (s) => {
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
    near(got.regularCashTakeHome, want.regular)
    near(got.supplemental.tax, want.suppTax)
    near(got.supplemental.net, want.suppNet)
    near(got.supplemental.withheld, want.withheld)
    near(got.supplemental.withholdingGap, want.gap)
  })
})

// ---------------------------------------------------------------------------
// 4. Properties that must hold for any inputs, in both years.
// ---------------------------------------------------------------------------
const GRID: Inputs[] = []
for (const salary of [0, 45000, 120000, 180000, 240000, 700000]) {
  for (const [bonus, rsu] of [
    [0, 0],
    [10000, 0],
    [0, 75000],
    [30000, 250000],
    [200000, 1500000],
  ]) {
    for (const mfj of [false, true]) {
      GRID.push(mk(salary, bonus, rsu, mfj, [20000, 4000, 1000, 0, 0, 500]))
      GRID.push(mk(salary, bonus, rsu, mfj, [0, 0, 0, 0, 0, 0]))
    }
  }
}

const each = (fn: (r: CalcResults, input: Inputs, year: TaxYear) => void) => {
  for (const year of TAX_YEARS) {
    for (const input of GRID) fn(calculate(input, TAX_YEAR_INFO[year].rates), input, year)
  }
}

describe('bonus / RSU invariants (120 input combinations × 2 years)', () => {
  it('wages are wages: salary + bonus + RSUs is taxed exactly like the same total as salary', () => {
    each((r, input, year) => {
      const asSalary = calculate(
        {
          ...input,
          grossSalary: input.grossSalary + input.bonus + input.rsuVest,
          bonus: 0,
          rsuVest: 0,
        },
        TAX_YEAR_INFO[year].rates,
      )
      for (const key of KEYS) {
        expect(r[key].taxes).toEqual(asSalary[key].taxes)
        expect(r[key].cashTakeHome).toBe(asSalary[key].cashTakeHome)
        expect(r[key].taxSavedByContrib).toBe(asSalary[key].taxSavedByContrib)
      }
    })
  })

  it('a dollar of bonus and a dollar of RSUs are interchangeable', () => {
    each((r, input, year) => {
      const swapped = calculate(
        { ...input, bonus: input.rsuVest, rsuVest: input.bonus },
        TAX_YEAR_INFO[year].rates,
      )
      for (const key of KEYS) {
        expect(swapped[key].taxes).toEqual(r[key].taxes)
        expect(swapped[key].supplemental).toEqual(r[key].supplemental)
      }
    })
  })

  it('cash take-home = regular pay + what is kept of the supplemental pay', () => {
    each((r) => {
      for (const key of KEYS) {
        const l = r[key]
        expect(l.regularCashTakeHome + l.supplemental.net).toBeCloseTo(l.cashTakeHome, 6)
        expect(l.supplemental.net + l.supplemental.tax).toBeCloseTo(l.supplemental.gross, 6)
        expect(l.supplemental.tax - l.supplemental.withheld).toBeCloseTo(
          l.supplemental.withholdingGap,
          6,
        )
      }
    })
  })

  it('regular pay equals the take-home of the salary on its own', () => {
    each((r, input, year) => {
      const alone = calculate({ ...input, bonus: 0, rsuVest: 0 }, TAX_YEAR_INFO[year].rates)
      for (const key of KEYS) {
        expect(r[key].regularCashTakeHome).toBeCloseTo(alone[key].cashTakeHome, 6)
      }
    })
  })

  it('supplemental pay is never taxed below the salary’s own average rate, nor above 60%', () => {
    each((r, input, year) => {
      if (input.bonus + input.rsuVest === 0) return
      const alone = calculate({ ...input, bonus: 0, rsuVest: 0 }, TAX_YEAR_INFO[year].rates)
      for (const key of KEYS) {
        const rate = r[key].supplemental.effectiveRate
        expect(rate).toBeGreaterThan(0)
        expect(rate).toBeLessThan(0.6)
        // Stacked on top, so it is taxed at least as heavily as the salary's
        // income tax + Medicare would be on average — except that Social Security
        // and the capped surcharges can already be used up, so compare income tax only.
        const income = (l: typeof alone.nyc) =>
          l.taxes.federalIncome + l.taxes.stateIncome + l.taxes.cityLocal
        const suppIncomeRate =
          (income(r[key]) - income(alone[key])) / r[key].supplemental.gross
        const salaryIncomeRate = input.grossSalary ? income(alone[key]) / input.grossSalary : 0
        expect(suppIncomeRate).toBeGreaterThanOrEqual(salaryIncomeRate - 1e-9)
      }
    })
  })

  it('more supplemental pay never lowers take-home', () => {
    for (const year of TAX_YEARS) {
      const rates = TAX_YEAR_INFO[year].rates
      let prev = calculate(DEFAULT_INPUTS, rates)
      for (let rsu = 5000; rsu <= 2_000_000; rsu += 45000) {
        const next = calculate({ ...DEFAULT_INPUTS, rsuVest: rsu }, rates)
        for (const key of KEYS) {
          expect(next[key].cashTakeHome).toBeGreaterThan(prev[key].cashTakeHome)
          expect(next[key].supplemental.tax).toBeGreaterThan(prev[key].supplemental.tax)
        }
        prev = next
      }
    }
  })
})

// ---------------------------------------------------------------------------
// 5. The flat-rate withholding estimate.
// ---------------------------------------------------------------------------
describe('flat-rate withholding on supplemental pay', () => {
  it('uses the published default rates in both years', () => {
    for (const rates of [DEFAULT_RATES_2026, DEFAULT_RATES_2027]) {
      expect(rates.params.fedSupplementalRate).toBe(0.22)
      expect(rates.params.fedSupplementalHighRate).toBe(0.37)
      expect(rates.params.fedSupplementalHighThreshold).toBe(1_000_000)
      expect(rates.params.nySupplementalRate).toBe(0.117)
      expect(rates.params.nycSupplementalRate).toBe(0.0425)
      expect(rates.params.caSupplementalRate).toBe(0.1023)
    }
  })

  // Salary high enough that Social Security, WA PFML and NY PFL are all capped,
  // so the only payroll tax on the bonus is Medicare 1.45% + Additional 0.9%
  // (plus the uncapped WA Cares / CA SDI).
  const base = mk(400000, 0, 0, false, [0, 0, 0, 0, 0, 0])
  const payroll = 0.0145 + 0.009

  it('withholds 22% federal up to $1M of supplemental pay', () => {
    const r = calculate({ ...base, bonus: 100000 }, R26)
    expect(r.seattle.supplemental.withheld).toBeCloseTo(100000 * (0.22 + payroll + 0.0058), 6)
    expect(r.nyc.supplemental.withheld).toBeCloseTo(
      100000 * (0.22 + 0.117 + 0.0425 + payroll),
      6,
    )
    expect(r.sfBay.supplemental.withheld).toBeCloseTo(
      100000 * (0.22 + 0.1023 + payroll + 0.013),
      6,
    )
  })

  it('withholds 37% federal on the part above $1M, counting bonus and RSUs together', () => {
    const r = calculate({ ...base, bonus: 400000, rsuVest: 900000 }, R26)
    const fed = 0.22 * 1_000_000 + 0.37 * 300_000
    expect(r.seattle.supplemental.withheld).toBeCloseTo(
      fed + 1_300_000 * (payroll + 0.0058),
      6,
    )
    expect(r.nyc.supplemental.withheld).toBeCloseTo(
      fed + 1_300_000 * (0.117 + 0.0425 + payroll),
      6,
    )
  })

  it('exactly $1M stays entirely at 22%', () => {
    const r = calculate({ ...base, rsuVest: 1_000_000 }, R26)
    expect(r.seattle.supplemental.withheld).toBeCloseTo(
      1_000_000 * (0.22 + payroll + 0.0058),
      6,
    )
  })

  it('a high earner is under-withheld; a modest earner is over-withheld', () => {
    const high = calculate({ ...base, rsuVest: 200000 }, R26) // 35% bracket vs 22% flat
    const modest = calculate(mk(50000, 3000, 0, false, [0, 0, 0, 0, 0, 0]), R26) // 12% vs 22%
    for (const key of KEYS) {
      expect(high[key].supplemental.withholdingGap).toBeGreaterThan(0)
      expect(modest[key].supplemental.withholdingGap).toBeLessThan(0)
    }
    // Seattle has only the federal piece: (35% − 22%) × 200,000.
    expect(high.seattle.supplemental.withholdingGap).toBeCloseTo(0.13 * 200000, 6)
  })

  it('respects edited withholding rates', () => {
    const rates = structuredClone(R26)
    rates.params.fedSupplementalRate = 0.3
    rates.params.caSupplementalRate = 0.066
    const r = calculate({ ...base, bonus: 100000 }, rates)
    expect(r.seattle.supplemental.withheld).toBeCloseTo(100000 * (0.3 + payroll + 0.0058), 6)
    expect(r.sfBay.supplemental.withheld).toBeCloseTo(
      100000 * (0.3 + 0.066 + payroll + 0.013),
      6,
    )
    // The real tax does not depend on the withholding rates.
    expect(r.seattle.supplemental.tax).toBeCloseTo(
      calculate({ ...base, bonus: 100000 }, R26).seattle.supplemental.tax,
      9,
    )
  })
})

// ---------------------------------------------------------------------------
// 6. Supplemental pay interacting with the caps.
// ---------------------------------------------------------------------------
describe('supplemental pay and the payroll caps', () => {
  it('Social Security stops once salary + bonus passes the wage base', () => {
    // 2026 base 184,500; no FICA-reducing contributions.
    const input = mk(170000, 30000, 0, false, [0, 0, 0, 0, 0, 0])
    const r = calculate(input, R26)
    const alone = calculate({ ...input, bonus: 0 }, R26)
    const ficaOnBonus = r.nyc.taxes.fica - alone.nyc.taxes.fica
    expect(ficaOnBonus).toBeCloseTo(0.062 * 14500 + 0.0145 * 30000, 6)
  })

  it('Additional Medicare starts where salary + RSUs passes the threshold', () => {
    const input = mk(190000, 0, 30000, false, [0, 0, 0, 0, 0, 0])
    const r = calculate(input, R26)
    const alone = calculate({ ...input, rsuVest: 0 }, R26)
    // Salary alone is above the SS base, so only Medicare + 0.9% on the 20k over 200k.
    expect(r.nyc.taxes.fica - alone.nyc.taxes.fica).toBeCloseTo(
      0.0145 * 30000 + 0.009 * 20000,
      6,
    )
  })

  it('NY PFL is not charged twice once the salary has hit its cap', () => {
    const r = calculate({ ...DEFAULT_INPUTS, bonus: 50000 }, R26)
    expect(r.nyc.taxes.nyPfl).toBe(400)
  })

  it('contributions larger than the salary do not make regular pay taxes negative', () => {
    const r = calculate(mk(10000, 90000, 0, false, [20000, 0, 0, 0, 0, 0]), R26)
    for (const key of KEYS) {
      expect(r[key].taxes.subtotal).toBeGreaterThan(0)
      expect(r[key].supplemental.tax).toBeGreaterThan(0)
      expect(Number.isFinite(r[key].regularCashTakeHome)).toBe(true)
    }
  })
})
