import { describe, it, expect } from 'vitest'
import {
  buildBudget,
  DEFAULT_BUDGET,
  HOUSING_TIERS,
  INCOME_RULES,
  LOCATION_KEYS,
} from './budget'
import { monthlySplit } from './budget'
import type { BudgetInputs } from './budget'
import { calculate } from './calc'
import { DEFAULT_INPUTS, DEFAULT_RATES_2026, DEFAULT_RATES_2027 } from './defaultRates'

// The default scenario: $180k Single, 2026. Cash take-home is
// NYC 98,972.22 / Seattle 110,172.00 / SF 100,013.40 (the workbook's golden values).
const results = calculate(DEFAULT_INPUTS, DEFAULT_RATES_2026)
const budget = (over: Partial<BudgetInputs> = {}): BudgetInputs => ({
  ...DEFAULT_BUDGET,
  ...over,
})

const FILLED: BudgetInputs = budget({
  expenses: {
    utilities: 200,
    groceries: 800,
    transport: 150,
    insurance: 50,
    debt: 500,
    savings: 1000,
    other: 600,
  },
  moveIn: { deposit: 2500, movers: 1500, brokerFee: 0, other: 0 },
})

describe('budget defaults', () => {
  it('starts on NYC, regular pay only, 30% for housing, nothing entered', () => {
    expect(DEFAULT_BUDGET.city).toBe('nyc')
    expect(DEFAULT_BUDGET.includeSupplemental).toBe(false)
    expect(DEFAULT_BUDGET.housingPct).toBe(0.3)
    expect(Object.values(DEFAULT_BUDGET.expenses).every((v) => v === 0)).toBe(true)
    expect(Object.values(DEFAULT_BUDGET.moveIn).every((v) => v === 0)).toBe(true)
  })

  it('reference tiers are 25 / 30 / 35% of take-home', () => {
    expect(HOUSING_TIERS).toEqual({ comfortable: 0.25, standard: 0.3, stretch: 0.35 })
  })

  it('income rules: 40× annual in NYC, 3× monthly (36× annual) elsewhere', () => {
    expect(INCOME_RULES.nyc.annualMultiple).toBe(40)
    expect(INCOME_RULES.seattle.annualMultiple).toBe(36)
    expect(INCOME_RULES.sfBay.annualMultiple).toBe(36)
  })
})

describe('income and housing — NYC, default scenario', () => {
  const b = buildBudget(results, budget())

  it('monthly take-home is the annual figure ÷ 12', () => {
    expect(b.city).toBe('nyc')
    expect(b.label).toBe('New York City')
    expect(b.income.annual).toBeCloseTo(98972.22, 2)
    expect(b.income.monthly).toBeCloseTo(98972.22 / 12, 1)
    expect(b.income.grossAnnual).toBe(180000)
    expect(b.income.excludedSupplemental).toBe(0)
  })

  it('housing is 30% of monthly take-home: $2,474.31', () => {
    expect(b.housing.pct).toBe(0.3)
    expect(b.housing.monthly).toBeCloseTo(2474.3055, 1)
    expect(b.housing.shareOfGross).toBeCloseTo((2474.3055 * 12) / 180000, 1)
  })

  it('tiers bracket the standard figure', () => {
    expect(b.housing.tiers.comfortable).toBeCloseTo(2061.92, 2)
    expect(b.housing.tiers.standard).toBeCloseTo(2474.31, 2)
    expect(b.housing.tiers.stretch).toBeCloseTo(2886.69, 2)
  })

  it('the 40× rule allows $4,500 on $180,000, so the target passes', () => {
    expect(b.approval.annualMultiple).toBe(40)
    expect(b.approval.maxRent).toBe(4500)
    expect(b.approval.passes).toBe(true)
  })
})

describe('each city', () => {
  it.each([
    ['nyc', 98972.22, 4500],
    ['seattle', 110172, 5000],
    ['sfBay', 100013.4, 5000],
  ] as const)('%s: take-home %f a year, rule allows $%i', (city, annual, maxRent) => {
    const b = buildBudget(results, budget({ city }))
    expect(b.income.annual).toBeCloseTo(annual, 2)
    expect(b.housing.monthly).toBeCloseTo((annual / 12) * 0.3, 2)
    expect(b.approval.maxRent).toBeCloseTo(maxRent, 1)
  })

  it('the comparison strip lists all three at the chosen share, whichever city is selected', () => {
    for (const city of LOCATION_KEYS) {
      const b = buildBudget(results, budget({ city, housingPct: 0.4 }))
      expect(b.cities.map((c) => c.key)).toEqual(['nyc', 'seattle', 'sfBay'])
      expect(b.cities[0].housing).toBeCloseTo((98972.22 / 12) * 0.4, 2)
      expect(b.cities[1].housing).toBeCloseTo((110172 / 12) * 0.4, 2)
      expect(b.cities[2].housing).toBeCloseTo((100013.4 / 12) * 0.4, 2)
      expect(b.cities.map((c) => c.approvalMaxRent)).toEqual([4500, 5000, 5000])
      // The selected city's strip entry matches the detailed figures.
      const own = b.cities.find((c) => c.key === city)!
      expect(own.housing).toBeCloseTo(b.housing.monthly, 9)
      expect(own.monthlyIncome).toBeCloseTo(b.income.monthly, 9)
    }
  })
})

describe('housing share', () => {
  it.each([0.1, 0.25, 0.33, 0.5, 0.6])('%f of take-home', (share) => {
    const b = buildBudget(results, budget({ housingPct: share }))
    expect(b.housing.monthly).toBeCloseTo((98972.22 / 12) * share, 1)
  })

  it('a target above the rule fails the approval check', () => {
    const b = buildBudget(results, budget({ housingPct: 0.6 }))
    expect(b.housing.monthly).toBeCloseTo(4948.61, 2)
    expect(b.approval.passes).toBe(false)
  })

  it('passes just under the rule and fails just over it', () => {
    // The share at which housing equals the $4,500 the rule allows.
    const exact = 4500 / (results.nyc.regularCashTakeHome / 12)
    expect(buildBudget(results, budget({ housingPct: exact * 0.9999 })).approval.passes).toBe(
      true,
    )
    expect(buildBudget(results, budget({ housingPct: exact * 1.0001 })).approval.passes).toBe(
      false,
    )
  })

  it.each([
    [-0.2, 0],
    [1.7, 1],
    [NaN, 0],
    [Infinity, 0],
  ])('clamps a nonsense share %f to %f', (bad, clamped) => {
    const b = buildBudget(results, budget({ housingPct: bad }))
    expect(b.housing.pct).toBe(clamped)
    expect(Number.isFinite(b.housing.monthly)).toBe(true)
  })
})

describe('the three periods', () => {
  it('with nothing else entered: six months and a year are 6× and 12× the month', () => {
    const b = buildBudget(results, budget())
    const { monthly, sixMonth, yearly } = b.periods
    expect(monthly.months).toBe(1)
    expect(sixMonth.months).toBe(6)
    expect(yearly.months).toBe(12)
    expect(monthly.income).toBeCloseTo(8247.685, 1)
    expect(monthly.leftover).toBeCloseTo(8247.685 - 2474.3055, 1)
    for (const key of ['income', 'housing', 'spending', 'savings', 'leftover'] as const) {
      expect(sixMonth[key]).toBeCloseTo(monthly[key] * 6, 1)
      expect(yearly[key]).toBeCloseTo(monthly[key] * 12, 1)
    }
    expect(yearly.income).toBeCloseTo(98972.22, 2)
    expect(sixMonth.oneTime).toBe(0)
  })

  it('spending and savings come off every month', () => {
    const b = buildBudget(results, FILLED)
    expect(b.periods.monthly.spending).toBe(2300) // all but savings
    expect(b.periods.monthly.savings).toBe(1000)
    expect(b.expensesMonthly).toBe(3300)
    // 8,247.685 − 2,474.3055 − 2,300 − 1,000
    expect(b.periods.monthly.leftover).toBeCloseTo(2473.3795, 1)
  })

  it('move-in costs are counted once, in the six-month and yearly columns only', () => {
    const b = buildBudget(results, FILLED)
    expect(b.moveInTotal).toBe(4000)
    expect(b.periods.monthly.oneTime).toBe(0)
    expect(b.periods.sixMonth.oneTime).toBe(4000)
    expect(b.periods.yearly.oneTime).toBe(4000)
    expect(b.periods.sixMonth.leftover).toBeCloseTo(2473.3795 * 6 - 4000, 1)
    expect(b.periods.yearly.leftover).toBeCloseTo(2473.3795 * 12 - 4000, 1)
  })

  it('every period balances: income = housing + spending + savings + one-time + leftover', () => {
    for (const city of LOCATION_KEYS) {
      const b = buildBudget(results, { ...FILLED, city, housingPct: 0.37 })
      for (const p of Object.values(b.periods)) {
        expect(p.housing + p.spending + p.savings + p.oneTime + p.leftover).toBeCloseTo(
          p.income,
          6,
        )
      }
    }
  })

  it('overspending shows as a negative leftover', () => {
    const b = buildBudget(results, {
      ...FILLED,
      housingPct: 0.5,
      expenses: { ...FILLED.expenses, other: 4000 },
    })
    expect(b.periods.monthly.leftover).toBeLessThan(0)
    expect(b.periods.yearly.leftover).toBeLessThan(b.periods.monthly.leftover)
  })
})

describe('savings and emergency fund', () => {
  it('nothing entered: the fund is three and six months of housing', () => {
    const b = buildBudget(results, budget())
    expect(b.savingsRate).toBe(0)
    expect(b.emergencyFund.monthlyEssentials).toBeCloseTo(2474.3055, 1)
    expect(b.emergencyFund.threeMonths).toBeCloseTo(2474.3055 * 3, 1)
    expect(b.emergencyFund.sixMonths).toBeCloseTo(2474.3055 * 6, 1)
    // All of the leftover is free: 7,422.92 ÷ 5,773.38
    expect(b.emergencyFund.monthsToThree).toBeCloseTo(7422.9165 / 5773.3795, 1)
  })

  it('filled in: savings rate 12.1%, essentials $4,774.31, 4.1 months to three months of cover', () => {
    const b = buildBudget(results, FILLED)
    expect(b.savingsRate).toBeCloseTo(1000 / 8247.685, 1)
    expect(b.emergencyFund.monthlyEssentials).toBeCloseTo(4774.3055, 1)
    expect(b.emergencyFund.threeMonths).toBeCloseTo(14322.9165, 1)
    expect(b.emergencyFund.sixMonths).toBeCloseTo(28645.833, 1)
    expect(b.emergencyFund.monthsToThree).toBeCloseTo(14322.9165 / 3473.3795, 1)
  })

  it('savings are not part of the essentials', () => {
    const a = buildBudget(results, FILLED)
    const more = buildBudget(results, {
      ...FILLED,
      expenses: { ...FILLED.expenses, savings: 2500 },
    })
    expect(more.emergencyFund.monthlyEssentials).toBe(a.emergencyFund.monthlyEssentials)
  })

  it('a negative leftover does not reduce the saving counted toward the fund', () => {
    const b = buildBudget(results, {
      ...FILLED,
      expenses: { ...FILLED.expenses, other: 9000 },
    })
    expect(b.periods.monthly.leftover).toBeLessThan(0)
    expect(b.emergencyFund.monthsToThree).toBeCloseTo(b.emergencyFund.threeMonths / 1000, 1)
  })

  it('no savings and nothing left: the fund can never be built', () => {
    const b = buildBudget(results, {
      ...budget({ housingPct: 1 }),
    })
    expect(b.periods.monthly.leftover).toBeCloseTo(0, 1)
    expect(b.emergencyFund.monthsToThree).toBeNull()
  })
})

describe('bonus and RSUs', () => {
  const withBonus = calculate({ ...DEFAULT_INPUTS, bonus: 20000 }, DEFAULT_RATES_2026)

  it('left out by default: the budget runs on regular paychecks and reports the extra', () => {
    const b = buildBudget(withBonus, budget())
    expect(b.income.annual).toBeCloseTo(98972.22, 2)
    expect(b.income.grossAnnual).toBe(180000)
    expect(b.income.excludedSupplemental).toBeCloseTo(12403, 2)
    expect(b.approval.maxRent).toBe(4500)
  })

  it('included on request: take-home and the landlord’s gross both rise', () => {
    const b = buildBudget(withBonus, budget({ includeSupplemental: true }))
    expect(b.income.annual).toBeCloseTo(111375.22, 2)
    expect(b.income.monthly).toBeCloseTo(111375.22 / 12, 1)
    expect(b.income.grossAnnual).toBe(200000)
    expect(b.income.excludedSupplemental).toBe(0)
    expect(b.approval.maxRent).toBe(5000)
    expect(b.housing.monthly).toBeCloseTo((111375.22 / 12) * 0.3, 1)
  })

  it('with no bonus or RSUs the switch changes nothing', () => {
    const off = buildBudget(results, budget())
    const on = buildBudget(results, budget({ includeSupplemental: true }))
    expect(on.income).toEqual(off.income)
    expect(on.periods).toEqual(off.periods)
  })
})

describe('follows the calculator', () => {
  it('uses the 2027 take-home when given 2027 results', () => {
    const y27 = calculate(DEFAULT_INPUTS, DEFAULT_RATES_2027)
    const b = buildBudget(y27, budget())
    expect(b.income.annual).toBeCloseTo(99422.51, 2)
    expect(b.housing.monthly).toBeCloseTo((99422.51 / 12) * 0.3, 2)
  })

  it('itemizing raises the budget by the tax it saves', () => {
    const itemized = calculate(
      {
        ...DEFAULT_INPUTS,
        itemize: true,
        mortgageInterest: 18000,
        propertyTax: 9000,
        charitable: 3000,
      },
      DEFAULT_RATES_2026,
    )
    const b = buildBudget(itemized, budget())
    expect(b.income.annual).toBeCloseTo(106491.35, 2)
  })

  it('zero income gives a zero budget without dividing by zero', () => {
    const zero = calculate(
      { ...DEFAULT_INPUTS, grossSalary: 0, contrib401k: 0, hsa: 0 },
      DEFAULT_RATES_2026,
    )
    const b = buildBudget(zero, FILLED)
    expect(b.income.monthly).toBe(0)
    expect(b.housing.monthly).toBe(0)
    expect(b.housing.shareOfGross).toBe(0)
    expect(b.savingsRate).toBe(0)
    expect(b.approval.maxRent).toBe(0)
    expect(b.periods.monthly.leftover).toBe(-3300)
  })
})

describe('monthlySplit — where a month goes', () => {
  const shares = (b: ReturnType<typeof buildBudget>) =>
    Object.fromEntries(monthlySplit(b).parts.map((p) => [p.key, p.share]))

  it('lists housing, spending, savings and leftover in that order', () => {
    const { parts } = monthlySplit(buildBudget(results, budget()))
    expect(parts.map((p) => p.key)).toEqual(['housing', 'spending', 'savings', 'leftover'])
    expect(parts.map((p) => p.label)).toEqual([
      'Housing',
      'Other spending',
      'Savings & investing',
      'Left over',
    ])
  })

  it('nothing entered: 30% housing, 70% left', () => {
    const b = buildBudget(results, budget())
    const s = shares(b)
    expect(s.housing).toBeCloseTo(0.3, 9)
    expect(s.spending).toBe(0)
    expect(s.savings).toBe(0)
    expect(s.leftover).toBeCloseTo(0.7, 9)
    expect(monthlySplit(b).overBy).toBe(0)
  })

  it('filled in: the slices are each line over take-home and add up to the whole', () => {
    const b = buildBudget(results, FILLED)
    const { parts, overBy } = monthlySplit(b)
    const s = shares(b)
    expect(s.housing).toBeCloseTo(0.3, 9)
    expect(s.spending).toBeCloseTo(2300 / 8247.685, 5)
    expect(s.savings).toBeCloseTo(1000 / 8247.685, 5)
    expect(s.leftover).toBeCloseTo(2473.38 / 8247.685, 5)
    expect(parts.reduce((sum, p) => sum + p.share, 0)).toBeCloseTo(1, 9)
    expect(parts.reduce((sum, p) => sum + p.amount, 0)).toBeCloseTo(b.income.monthly, 6)
    expect(overBy).toBe(0)
  })

  it('overspending: no leftover slice, the shortfall is reported, shares are of the outgoings', () => {
    const b = buildBudget(results, {
      ...budget(),
      expenses: { ...DEFAULT_BUDGET.expenses, other: 7000 },
    })
    const { parts, overBy } = monthlySplit(b)
    const s = shares(b)
    // 2,474.31 + 7,000 against 8,247.69 of take-home
    expect(overBy).toBeCloseTo(1226.62, 1)
    expect(s.leftover).toBe(0)
    expect(s.housing).toBeCloseTo(2474.31 / 9474.31, 4)
    expect(s.spending).toBeCloseTo(7000 / 9474.31, 4)
    expect(parts.reduce((sum, p) => sum + p.share, 0)).toBeCloseTo(1, 9)
  })

  it('in buy mode the housing slice is the home’s cost', () => {
    const b = buildBudget(results, {
      ...budget(),
      mode: 'buy',
      mortgage: {
        homePrice: 600000,
        downPaymentPct: 0.2,
        ratePct: 6.5,
        termYears: 30,
        propertyTaxRatePct: 1.2,
        insuranceAnnual: 1800,
        hoaMonthly: 300,
        pmiRatePct: 0,
      },
    })
    expect(monthlySplit(b).parts[0].amount).toBeCloseTo(4083.93, 2)
  })

  it('zero income gives zero shares, not NaN', () => {
    const zero = calculate(
      { ...DEFAULT_INPUTS, grossSalary: 0, contrib401k: 0, hsa: 0 },
      DEFAULT_RATES_2026,
    )
    const { parts } = monthlySplit(buildBudget(zero, budget()))
    for (const p of parts) expect(p.share).toBe(0)
  })
})
