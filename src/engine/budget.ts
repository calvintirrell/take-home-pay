import type { CalcResults, LocationKey, LocationResult } from './types'
import {
  DEFAULT_MORTGAGE,
  lenderCheck,
  maxHomePrice,
  mortgagePayment,
  type LenderCheck,
  type MortgageInputs,
  type MortgagePayment,
} from './mortgage'

// ---------------------------------------------------------------------------
// Budget engine — turns one city's cash take-home into a monthly, six-month and
// yearly budget built around housing. Pure: it only reads the tax engine's
// results and the user's budget choices.
//
// Everything here is a rule of thumb for planning, not advice: the housing
// tiers are shares of take-home, and the "approval" figures are the income
// multiples landlords commonly ask for.
// ---------------------------------------------------------------------------

export const LOCATION_KEYS: LocationKey[] = ['nyc', 'seattle', 'sfBay']

/** Housing as a share of take-home: three reference points shown beside the user's own target. */
export const HOUSING_TIERS = { comfortable: 0.25, standard: 0.3, stretch: 0.35 } as const

/**
 * What landlords commonly require before approving a lease. New York City uses
 * annual income of 40× the monthly rent; elsewhere the usual ask is monthly
 * income of about 3× the rent (annual income of 36×).
 */
export const INCOME_RULES: Record<LocationKey, { annualMultiple: number; label: string }> = {
  nyc: { annualMultiple: 40, label: 'annual income of 40× the monthly rent' },
  seattle: { annualMultiple: 36, label: 'monthly income of 3× the rent' },
  sfBay: { annualMultiple: 36, label: 'monthly income of 3× the rent' },
}

/** Monthly amounts the user plans to spend or set aside besides housing. */
export interface MonthlyExpenses {
  utilities: number
  groceries: number
  transport: number
  insurance: number
  debt: number
  savings: number
  other: number
}

/** One-time costs of moving in. */
export interface MoveInCosts {
  deposit: number
  movers: number
  brokerFee: number
  other: number
}

export interface BudgetInputs {
  city: LocationKey
  /** Renting, or buying with a mortgage. */
  mode: 'rent' | 'buy'
  /** The home being considered (used in buy mode). */
  mortgage: MortgageInputs
  /** Count after-tax bonus and RSUs as budget income. Off: regular paychecks only. */
  includeSupplemental: boolean
  /** Housing target as a fraction of monthly take-home (0.3 = 30%). */
  housingPct: number
  expenses: MonthlyExpenses
  moveIn: MoveInCosts
}

export const DEFAULT_BUDGET: BudgetInputs = {
  city: 'nyc',
  mode: 'rent',
  mortgage: DEFAULT_MORTGAGE,
  includeSupplemental: false,
  housingPct: 0.3,
  expenses: {
    utilities: 0,
    groceries: 0,
    transport: 0,
    insurance: 0,
    debt: 0,
    savings: 0,
    other: 0,
  },
  moveIn: { deposit: 0, movers: 0, brokerFee: 0, other: 0 },
}

/** The budget over one span of time. */
export interface BudgetPeriod {
  months: number
  income: number
  housing: number
  /** Everything in MonthlyExpenses except savings. */
  spending: number
  savings: number
  /** Move-in costs; zero in the single-month view, counted once in the longer ones. */
  oneTime: number
  leftover: number
}

export interface CitySnapshot {
  key: LocationKey
  label: string
  monthlyIncome: number
  /** Housing at the user's target share. */
  housing: number
  /** The most rent the usual income rule would approve. */
  approvalMaxRent: number
}

export interface BudgetResult {
  city: LocationKey
  label: string
  income: {
    /** Take-home counted in the budget, per year and per month. */
    annual: number
    monthly: number
    /** Gross pay a landlord would look at (same income basis). */
    grossAnnual: number
    /** After-tax bonus/RSU money left out of the monthly budget (0 when included). */
    excludedSupplemental: number
  }
  housing: {
    /** Housing as a share of take-home (the target, or what the home actually costs). */
    pct: number
    monthly: number
    /** The target share applied to take-home, whatever the mode. */
    targetMonthly: number
    /** Where `monthly` comes from: the target share, or the entered home's payment. */
    source: 'target' | 'mortgage'
    tiers: Record<keyof typeof HOUSING_TIERS, number>
    /** Housing as a share of gross monthly pay. */
    shareOfGross: number
  }
  approval: {
    annualMultiple: number
    label: string
    maxRent: number
    /** Whether the housing target fits under the income rule. */
    passes: boolean
  }
  /** Buy mode only: what the target supports, the entered home's cost, and the lender's test. */
  purchase: {
    affordablePrice: number
    payment: MortgagePayment | null
    lender: LenderCheck
  } | null
  expensesMonthly: number
  moveInTotal: number
  periods: { monthly: BudgetPeriod; sixMonth: BudgetPeriod; yearly: BudgetPeriod }
  /** Savings ÷ take-home. */
  savingsRate: number
  emergencyFund: {
    /** Housing plus spending — what a month costs with no saving. */
    monthlyEssentials: number
    threeMonths: number
    sixMonths: number
    /** Months to reach the three-month fund from savings plus any leftover; null if nothing is free. */
    monthsToThree: number | null
  }
  cities: CitySnapshot[]
}

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0)

/** Take-home and gross pay on the chosen income basis. */
function incomeBasis(r: LocationResult, includeSupplemental: boolean) {
  return {
    annual: includeSupplemental ? r.cashTakeHome : r.regularCashTakeHome,
    grossAnnual: includeSupplemental ? r.gross : r.income.salary,
  }
}

/** Clamp the housing share to a sane 0–100%. */
function clampPct(pct: number): number {
  if (!Number.isFinite(pct)) return 0
  return Math.min(1, Math.max(0, pct))
}

export function buildBudget(results: CalcResults, inputs: BudgetInputs): BudgetResult {
  const r = results[inputs.city]
  const basis = incomeBasis(r, inputs.includeSupplemental)
  const monthly = basis.annual / 12
  const targetPct = clampPct(inputs.housingPct)
  const targetMonthly = monthly * targetPct

  // In buy mode, once a price is entered, the home's real monthly cost is the housing line.
  const buying = inputs.mode === 'buy'
  const payment =
    buying && inputs.mortgage.homePrice > 0 ? mortgagePayment(inputs.mortgage) : null
  const housing = payment ? payment.total : targetMonthly
  const pct = payment ? (monthly === 0 ? 0 : housing / monthly) : targetPct

  const rule = INCOME_RULES[inputs.city]
  const maxRent = basis.grossAnnual / rule.annualMultiple

  const { savings, ...rest } = inputs.expenses
  const spending = sum(Object.values(rest))
  const moveInTotal = sum(Object.values(inputs.moveIn))

  const period = (months: number): BudgetPeriod => {
    const oneTime = months > 1 ? moveInTotal : 0
    return {
      months,
      income: monthly * months,
      housing: housing * months,
      spending: spending * months,
      savings: savings * months,
      oneTime,
      leftover: (monthly - housing - spending - savings) * months - oneTime,
    }
  }
  const periods = { monthly: period(1), sixMonth: period(6), yearly: period(12) }

  const monthlyEssentials = housing + spending
  const freeEachMonth = savings + Math.max(0, periods.monthly.leftover)

  return {
    city: inputs.city,
    label: r.label,
    income: {
      annual: basis.annual,
      monthly,
      grossAnnual: basis.grossAnnual,
      excludedSupplemental: inputs.includeSupplemental ? 0 : r.supplemental.net,
    },
    housing: {
      pct,
      monthly: housing,
      targetMonthly,
      source: payment ? 'mortgage' : 'target',
      tiers: {
        comfortable: monthly * HOUSING_TIERS.comfortable,
        standard: monthly * HOUSING_TIERS.standard,
        stretch: monthly * HOUSING_TIERS.stretch,
      },
      shareOfGross: basis.grossAnnual === 0 ? 0 : (housing * 12) / basis.grossAnnual,
    },
    approval: {
      annualMultiple: rule.annualMultiple,
      label: rule.label,
      maxRent,
      passes: housing <= maxRent,
    },
    purchase: buying
      ? {
          affordablePrice: maxHomePrice(targetMonthly, inputs.mortgage),
          payment,
          lender: lenderCheck(housing, inputs.expenses.debt, basis.grossAnnual),
        }
      : null,
    expensesMonthly: spending + savings,
    moveInTotal,
    periods,
    savingsRate: monthly === 0 ? 0 : savings / monthly,
    emergencyFund: {
      monthlyEssentials,
      threeMonths: monthlyEssentials * 3,
      sixMonths: monthlyEssentials * 6,
      monthsToThree: freeEachMonth > 0 ? (monthlyEssentials * 3) / freeEachMonth : null,
    },
    cities: LOCATION_KEYS.map((key) => {
      const c = results[key]
      const b = incomeBasis(c, inputs.includeSupplemental)
      return {
        key,
        label: c.label,
        monthlyIncome: b.annual / 12,
        housing: (b.annual / 12) * targetPct,
        approvalMaxRent: b.grossAnnual / INCOME_RULES[key].annualMultiple,
      }
    }),
  }
}

/** One slice of a month's take-home. */
export interface SplitPart {
  key: 'housing' | 'spending' | 'savings' | 'leftover'
  label: string
  amount: number
  /** Share of the bar: of take-home, or of total outgoings when those exceed take-home. */
  share: number
}

/**
 * How a month of take-home divides between housing, other spending, savings and
 * what is left. When the plan spends more than comes in there is no leftover
 * slice; `overBy` says by how much, and the shares are of the outgoings.
 */
export function monthlySplit(b: BudgetResult): { parts: SplitPart[]; overBy: number } {
  const m = b.periods.monthly
  const leftover = Math.max(0, m.leftover)
  const overBy = Math.max(0, -m.leftover)
  const whole = Math.max(m.income, m.housing + m.spending + m.savings)
  const part = (key: SplitPart['key'], label: string, amount: number): SplitPart => ({
    key,
    label,
    amount,
    share: whole === 0 ? 0 : amount / whole,
  })
  return {
    parts: [
      part('housing', 'Housing', m.housing),
      part('spending', 'Other spending', m.spending),
      part('savings', 'Savings & investing', m.savings),
      part('leftover', 'Left over', leftover),
    ],
    overBy,
  }
}
