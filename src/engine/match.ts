import type { Inputs } from './types'
import type { ContributionLimits } from './taxYears'

// ---------------------------------------------------------------------------
// Employer 401(k) match — who puts how much into the account.
//
// A match is stated as two numbers: the employer adds `matchRatePct` percent of
// every dollar you contribute, until your own contributions reach
// `matchUpToPct` percent of pay ("50% of the first 6%"). Pure: it reads the
// inputs and the year's limits and touches nothing else.
//
// The match is the employer's money. It never appears in a paycheck, it is not
// taxed now, and it does NOT count toward the employee limit — so it changes no
// tax figure and no take-home figure. It is reported beside them.
//
// Assumptions: the match is figured on base salary (not bonus or RSUs), on pay
// up to the IRS compensation limit, and contributions are spread evenly over
// the year, so a plan that matches paycheck by paycheck gives the same total.
// ---------------------------------------------------------------------------

export interface Match401k {
  /** Both match numbers are filled in. */
  configured: boolean

  /** Your own contribution for the year. */
  employee: number
  /** The year's employee contribution limit (under age 50). */
  employeeLimit: number
  /** employee ÷ employeeLimit. Above 1 when the entry is over the limit. */
  shareOfLimit: number
  /** How much more you could put in before reaching the limit. */
  roomLeft: number
  /** How far the entry is over the limit (0 when within it). */
  overLimit: number
  /** employee ÷ salary (0 when there is no salary). */
  shareOfSalary: number

  /** Salary the match is figured on: salary, capped at the IRS compensation limit. */
  eligiblePay: number
  /** What you must contribute to collect the whole match. */
  fullMatchContribution: number
  /** The most the employer would add in the year. */
  maxEmployer: number
  /** What the employer adds at your contribution. */
  employer: number
  /** maxEmployer − employer: match money left unclaimed. */
  unclaimed: number
  /** Extra you would need to contribute to collect the whole match. */
  toFullMatch: number

  /** employee + employer. */
  total: number
  /** employee ÷ total (0 when nothing goes in). */
  employeeShare: number
  /** employer ÷ total (0 when nothing goes in). */
  employerShare: number
}

type MatchInputs = Pick<
  Inputs,
  'grossSalary' | 'contrib401k' | 'matchRatePct' | 'matchUpToPct'
>
type MatchLimits = Pick<ContributionLimits, 'contrib401k' | 'compLimit401k'>

const ratio = (numerator: number, denominator: number): number =>
  denominator === 0 ? 0 : numerator / denominator

/** A non-negative finite number, or 0. */
const clean = (n: number): number => (Number.isFinite(n) && n > 0 ? n : 0)

export function match401k(inputs: MatchInputs, limits: MatchLimits): Match401k {
  const salary = clean(inputs.grossSalary)
  const employee = clean(inputs.contrib401k)
  const rate = clean(inputs.matchRatePct) / 100
  // Nobody can contribute more than all of their pay.
  const upTo = Math.min(clean(inputs.matchUpToPct), 100) / 100
  const configured = rate > 0 && upTo > 0

  const employeeLimit = limits.contrib401k
  const eligiblePay = Math.min(salary, limits.compLimit401k)
  const fullMatchContribution = configured ? upTo * eligiblePay : 0
  const maxEmployer = rate * fullMatchContribution
  const employer = rate * Math.min(employee, fullMatchContribution)
  const total = employee + employer

  return {
    configured,
    employee,
    employeeLimit,
    shareOfLimit: ratio(employee, employeeLimit),
    roomLeft: Math.max(0, employeeLimit - employee),
    overLimit: Math.max(0, employee - employeeLimit),
    shareOfSalary: ratio(employee, salary),
    eligiblePay,
    fullMatchContribution,
    maxEmployer,
    employer,
    unclaimed: maxEmployer - employer,
    toFullMatch: Math.max(0, fullMatchContribution - employee),
    total,
    employeeShare: ratio(employee, total),
    employerShare: ratio(employer, total),
  }
}
