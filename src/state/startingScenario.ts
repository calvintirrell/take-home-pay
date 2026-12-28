import { DEFAULT_INPUTS } from '../engine/defaultRates'
import { DEFAULT_BUDGET, type BudgetInputs } from '../engine/budget'
import type { Inputs } from '../engine/types'
import type { TaxYear } from '../engine/taxYears'

// The scenario the app opens on, and the one "Reset to defaults" goes back to:
// the numbers and choices on both tabs before anyone has changed anything.
//
// This is separate from the engine's DEFAULT_INPUTS / DEFAULT_BUDGET /
// DEFAULT_TAX_YEAR on purpose. Those are the workbook's sample and the blank
// budget: they are the baseline the engine is proven against and the meaning
// of a field that an older share link or an older saved budget does not carry,
// so they must not move. Change the figures below to change what a new visitor
// sees; nothing else depends on them.
//
// The figures are round example numbers, not anyone's actual pay.

/** The tax year shown when no link and no earlier visit says otherwise. */
export const STARTING_TAX_YEAR: TaxYear = 2027

/** Calculator tab: a single filer with a 401(k) match and an RSU grant. */
export const STARTING_INPUTS: Inputs = {
  ...DEFAULT_INPUTS,
  grossSalary: 140000,
  filingStatus: 'Single',
  contrib401k: 24500,
  hsa: 0,
  // "50% of the first 6%"
  matchRatePct: 50,
  matchUpToPct: 6,
  // A grant vesting over three years, front-loaded, showing its first year.
  rsuUseSchedule: true,
  rsuGrant: 10000,
  rsuVestYears: 3,
  rsuPattern: 'front',
  rsuYear: 1,
  payPeriods: 26,
}

/** Budget tab: renting in Seattle with a quarter of take-home for housing. */
export const STARTING_BUDGET: BudgetInputs = {
  ...DEFAULT_BUDGET,
  city: 'seattle',
  mode: 'rent',
  includeSupplemental: false,
  housingPct: 0.25,
  expenses: {
    utilities: 200,
    groceries: 400,
    transport: 700,
    insurance: 200,
    debt: 2000,
    savings: 1600,
    other: 200,
  },
}

/** A fresh copy of the starting Calculator inputs, safe to hand to state. */
export function startingInputs(): Inputs {
  return structuredClone(STARTING_INPUTS)
}

/** A fresh copy of the starting Budget choices, safe to hand to state. */
export function startingBudget(): BudgetInputs {
  return structuredClone(STARTING_BUDGET)
}
