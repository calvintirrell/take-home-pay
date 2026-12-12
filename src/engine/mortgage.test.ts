import { describe, it, expect } from 'vitest'
import { buildBudget, DEFAULT_BUDGET, type BudgetInputs } from './budget'
import { calculate } from './calc'
import { DEFAULT_INPUTS, DEFAULT_RATES_2026 } from './defaultRates'
import {
  DEFAULT_MORTGAGE,
  firstYearInterest,
  lenderCheck,
  maxHomePrice,
  monthlyPrincipalAndInterest,
  mortgagePayment,
  type MortgageInputs,
} from './mortgage'

// Reference payments were computed independently (bisection on a month-by-month
// balance, not the closed-form formula the engine uses) and match the standard
// published amortization figures.

const HOME: MortgageInputs = {
  homePrice: 600000,
  downPaymentPct: 0.2,
  ratePct: 6.5,
  termYears: 30,
  propertyTaxRatePct: 1.2,
  insuranceAnnual: 1800,
  hoaMonthly: 300,
  pmiRatePct: 0.5,
}

describe('monthlyPrincipalAndInterest', () => {
  it.each([
    [400000, 6, 30, 2398.2],
    [300000, 7, 30, 1995.91],
    [200000, 5, 15, 1581.59],
    [480000, 6.5, 30, 3033.93],
    [540000, 6.5, 30, 3413.17],
  ])('$%i at %f%% over %i years is $%f a month', (loan, rate, years, expected) => {
    expect(monthlyPrincipalAndInterest(loan, rate, years)).toBeCloseTo(expected, 2)
  })

  it('a 0% loan is the balance spread evenly', () => {
    expect(monthlyPrincipalAndInterest(360000, 0, 30)).toBe(1000)
  })

  it('pays the loan off exactly over the term', () => {
    const payment = monthlyPrincipalAndInterest(400000, 6, 30)
    let balance = 400000
    for (let i = 0; i < 360; i++) balance = balance * (1 + 0.06 / 12) - payment
    expect(Math.abs(balance)).toBeLessThan(0.01)
  })

  it('scales with the loan and rises with the rate', () => {
    expect(monthlyPrincipalAndInterest(800000, 6, 30)).toBeCloseTo(2 * 2398.2, 1)
    expect(monthlyPrincipalAndInterest(400000, 7, 30)).toBeGreaterThan(2398.2)
    expect(monthlyPrincipalAndInterest(400000, 6, 15)).toBeGreaterThan(2398.2)
  })

  it.each([
    [0, 6, 30],
    [-5000, 6, 30],
    [400000, 6, 0],
  ])('no loan or no term gives 0 (%i, %f, %i)', (loan, rate, years) => {
    expect(monthlyPrincipalAndInterest(loan, rate, years)).toBe(0)
  })

  it('treats a negative or invalid rate as 0%', () => {
    expect(monthlyPrincipalAndInterest(360000, -3, 30)).toBe(1000)
    expect(monthlyPrincipalAndInterest(360000, NaN, 30)).toBe(1000)
  })
})

describe('firstYearInterest', () => {
  it.each([
    [400000, 6, 30, 23866.38],
    [300000, 7, 30, 20903.46],
    [200000, 5, 15, 9791.35],
    [480000, 6.5, 30, 31042.04],
  ])('$%i at %f%% over %i years: $%f in year one', (loan, rate, years, expected) => {
    expect(firstYearInterest(loan, rate, years)).toBeCloseTo(expected, 2)
  })

  it('is a little under a full year of interest on the opening balance', () => {
    const interest = firstYearInterest(400000, 6, 30)
    expect(interest).toBeLessThan(400000 * 0.06)
    expect(interest).toBeGreaterThan(400000 * 0.06 * 0.98)
  })

  it('is zero at 0% and for no loan', () => {
    expect(firstYearInterest(400000, 0, 30)).toBe(0)
    expect(firstYearInterest(0, 6, 30)).toBe(0)
  })
})

describe('mortgagePayment', () => {
  it('20% down: loan payment, tax, insurance and dues, no mortgage insurance', () => {
    const p = mortgagePayment(HOME)
    expect(p.downPayment).toBe(120000)
    expect(p.loan).toBe(480000)
    expect(p.principalAndInterest).toBeCloseTo(3033.93, 2)
    expect(p.propertyTax).toBeCloseTo(600, 9) // 1.2% of 600,000 ÷ 12
    expect(p.propertyTaxAnnual).toBeCloseTo(7200, 9)
    expect(p.insurance).toBe(150)
    expect(p.hoa).toBe(300)
    expect(p.pmi).toBe(0)
    expect(p.total).toBeCloseTo(4083.93, 2)
    expect(p.firstYearInterest).toBeCloseTo(31042.04, 2)
  })

  it('10% down: a bigger loan plus mortgage insurance', () => {
    const p = mortgagePayment({ ...HOME, downPaymentPct: 0.1 })
    expect(p.downPayment).toBe(60000)
    expect(p.loan).toBe(540000)
    expect(p.principalAndInterest).toBeCloseTo(3413.17, 2)
    expect(p.pmi).toBeCloseTo(225, 9) // 0.5% of 540,000 ÷ 12
    expect(p.total).toBeCloseTo(4688.17, 2)
  })

  it('mortgage insurance stops at exactly 20% down', () => {
    expect(mortgagePayment({ ...HOME, downPaymentPct: 0.1999 }).pmi).toBeGreaterThan(0)
    expect(mortgagePayment({ ...HOME, downPaymentPct: 0.2 }).pmi).toBe(0)
    expect(mortgagePayment({ ...HOME, downPaymentPct: 0.5 }).pmi).toBe(0)
  })

  it('the parts always add up to the total', () => {
    for (const down of [0, 0.05, 0.2, 0.4, 1]) {
      const p = mortgagePayment({ ...HOME, downPaymentPct: down })
      expect(p.principalAndInterest + p.propertyTax + p.insurance + p.hoa + p.pmi).toBeCloseTo(
        p.total,
        9,
      )
      expect(p.loan + p.downPayment).toBeCloseTo(600000, 6)
    }
  })

  it('paying cash leaves only tax, insurance and dues', () => {
    const p = mortgagePayment({ ...HOME, downPaymentPct: 1 })
    expect(p.loan).toBe(0)
    expect(p.principalAndInterest).toBe(0)
    expect(p.total).toBeCloseTo(1050, 9)
    expect(p.firstYearInterest).toBe(0)
  })

  it('nothing entered costs nothing', () => {
    const p = mortgagePayment(DEFAULT_MORTGAGE)
    expect(p.total).toBe(0)
    expect(p.loan).toBe(0)
  })

  it('clamps a nonsense down payment', () => {
    expect(mortgagePayment({ ...HOME, downPaymentPct: 1.5 }).loan).toBe(0)
    expect(mortgagePayment({ ...HOME, downPaymentPct: -0.3 }).loan).toBe(600000)
  })
})

describe('maxHomePrice', () => {
  it.each([0.2, 0.1, 0.05, 0.35])('inverts mortgagePayment at %f down', (down) => {
    const m = { ...HOME, downPaymentPct: down }
    const total = mortgagePayment(m).total
    expect(maxHomePrice(total, m)).toBeCloseTo(600000, 4)
  })

  it('a bigger budget buys proportionally more once fixed costs are covered', () => {
    const base = maxHomePrice(3000, HOME)
    // Fixed costs are 150 + 300 = 450 a month.
    expect(maxHomePrice(450 + 2 * (3000 - 450), HOME)).toBeCloseTo(2 * base, 4)
  })

  it('a higher rate buys less; more down buys more', () => {
    expect(maxHomePrice(4000, { ...HOME, ratePct: 8 })).toBeLessThan(maxHomePrice(4000, HOME))
    expect(maxHomePrice(4000, { ...HOME, downPaymentPct: 0.4 })).toBeGreaterThan(
      maxHomePrice(4000, HOME),
    )
  })

  it('is zero when insurance and dues alone use up the budget', () => {
    expect(maxHomePrice(450, HOME)).toBe(0)
    expect(maxHomePrice(200, HOME)).toBe(0)
    expect(maxHomePrice(0, HOME)).toBe(0)
  })
})

describe('lenderCheck (28/36)', () => {
  // $180,000 a year is $15,000 a month: 28% = 4,200 and 36% = 5,400.
  it('passes both limits', () => {
    const c = lenderCheck(4083.93, 500, 180000)
    expect(c.frontRatio).toBeCloseTo(0.27226, 4)
    expect(c.backRatio).toBeCloseTo(0.3056, 4)
    expect(c.passesFront).toBe(true)
    expect(c.passesBack).toBe(true)
    expect(c.maxHousing).toBeCloseTo(4200, 9) // the 28% limit binds
  })

  it('fails the 36% limit when other debt is heavy', () => {
    const c = lenderCheck(4083.93, 1500, 180000)
    expect(c.passesFront).toBe(true)
    expect(c.passesBack).toBe(false)
    expect(c.maxHousing).toBeCloseTo(3900, 9) // 5,400 − 1,500
  })

  it('fails the 28% limit when the home is too expensive', () => {
    const c = lenderCheck(4688.17, 0, 180000)
    expect(c.passesFront).toBe(false)
    expect(c.passesBack).toBe(true)
  })

  it('passes exactly at the limits', () => {
    const c = lenderCheck(4200, 1200, 180000)
    expect(c.passesFront).toBe(true)
    expect(c.passesBack).toBe(true)
  })

  it('never reports a negative maximum, and fails with no income', () => {
    expect(lenderCheck(1000, 9000, 180000).maxHousing).toBe(0)
    const none = lenderCheck(1000, 0, 0)
    expect(none.passesFront).toBe(false)
    expect(none.passesBack).toBe(false)
    expect(none.frontRatio).toBe(0)
  })
})

describe('buy mode in the budget', () => {
  const results = calculate(DEFAULT_INPUTS, DEFAULT_RATES_2026)
  const buy = (mortgage: Partial<MortgageInputs> = {}, over: Partial<BudgetInputs> = {}) =>
    buildBudget(results, {
      ...DEFAULT_BUDGET,
      mode: 'buy',
      mortgage: { ...HOME, homePrice: 0, ...mortgage },
      ...over,
    })

  it('rent mode has no purchase section', () => {
    expect(buildBudget(results, DEFAULT_BUDGET).purchase).toBeNull()
    expect(buildBudget(results, DEFAULT_BUDGET).housing.source).toBe('target')
  })

  it('without a price the housing line stays on the target and shows what it buys', () => {
    const b = buy()
    expect(b.housing.source).toBe('target')
    expect(b.housing.monthly).toBeCloseTo(2474.31, 1)
    expect(b.purchase!.payment).toBeNull()
    // The price the target supports costs exactly the target each month.
    const price = b.purchase!.affordablePrice
    expect(price).toBeGreaterThan(300000)
    expect(price).toBeLessThan(360000)
    expect(mortgagePayment({ ...HOME, homePrice: price }).total).toBeCloseTo(
      b.housing.targetMonthly,
      6,
    )
  })

  it('with a price the home’s cost becomes the housing line', () => {
    const b = buy({ homePrice: 600000 })
    expect(b.housing.source).toBe('mortgage')
    expect(b.housing.monthly).toBeCloseTo(4083.93, 2)
    expect(b.housing.targetMonthly).toBeCloseTo(2474.31, 1)
    expect(b.housing.pct).toBeCloseTo(4083.93 / 8247.685, 4)
    expect(b.periods.monthly.housing).toBeCloseTo(4083.93, 2)
    expect(b.periods.yearly.housing).toBeCloseTo(4083.93 * 12, 1)
    expect(b.periods.monthly.leftover).toBeCloseTo(8247.685 - 4083.93, 1)
    expect(b.emergencyFund.monthlyEssentials).toBeCloseTo(4083.93, 2)
  })

  it('applies the 28/36 test to the housing line and the debt entered', () => {
    const ok = buy({ homePrice: 600000 })
    expect(ok.purchase!.lender.passesFront).toBe(true)
    expect(ok.purchase!.lender.passesBack).toBe(true)

    const indebted = buy(
      { homePrice: 600000 },
      { expenses: { ...DEFAULT_BUDGET.expenses, debt: 1500 } },
    )
    expect(indebted.purchase!.lender.passesBack).toBe(false)
    expect(indebted.purchase!.lender.maxHousing).toBeCloseTo(3900, 6)
  })

  it('the city strip keeps comparing the target share, not this home', () => {
    const b = buy({ homePrice: 600000 })
    expect(b.cities[0].housing).toBeCloseTo(2474.31, 1)
    expect(b.cities[1].housing).toBeCloseTo((110172 / 12) * 0.3, 1)
  })

  it('a mortgage entered while renting is ignored', () => {
    const b = buildBudget(results, {
      ...DEFAULT_BUDGET,
      mode: 'rent',
      mortgage: HOME,
    })
    expect(b.housing.source).toBe('target')
    expect(b.purchase).toBeNull()
  })
})
